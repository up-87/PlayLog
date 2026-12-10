package it.pieper.playlog.quiz

import it.pieper.playlog.PageResponse
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.jooq.tables.records.QuizAnswersRecord
import it.pieper.playlog.jooq.tables.records.QuizDuelsRecord
import it.pieper.playlog.jooq.tables.references.QUIZ_ANSWERS
import it.pieper.playlog.jooq.tables.references.QUIZ_CATEGORIES
import it.pieper.playlog.jooq.tables.references.QUIZ_DUELS
import it.pieper.playlog.jooq.tables.references.QUIZ_LEGS
import it.pieper.playlog.jooq.tables.references.QUIZ_QUESTIONS
import it.pieper.playlog.jooq.tables.references.USERS
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.http.HttpStatus
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.server.ResponseStatusException
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.random.Random

enum class DuelStatus { OPEN, ACTIVE, FINISHED, DECLINED }

/** What the reader does next in a duel: choose a category, answer, wait for the other, or wait for a stranger to be matched. */
enum class DuelAction { CHOOSE, PLAY, WAIT, MATCHING, FINISHED, DECLINED }

enum class DuelOutcome { WON, LOST, DRAW }

/** A duel against [opponent], named, or against a stranger of about the same rating when there is none. */
data class StartDuelRequest(val opponent: String? = null, val language: String)

data class ChooseRequest(val categoryId: UUID)

/** [choice] is the place of the answer as it was shown, 0 to 3; none when the time ran out. */
data class AnswerRequest(val leg: Int, val slot: Int, val choice: Int?)

data class CategoryChoice(val id: UUID, val name: String, val icon: String)

/** An answer given: its text, none when the time ran out, and whether it was right. */
data class GivenAnswer(val text: String?, val right: Boolean)

data class QuestionRow(val question: String, val correct: String, val mine: GivenAnswer?, val theirs: GivenAnswer?)

/** A leg: the four categories offered, the one [chooser] took, and its questions in the order asked. */
data class LegView(val leg: Int, val chooser: String?, val offered: List<CategoryChoice>, val category: CategoryChoice?, val rows: List<QuestionRow>)

data class DuelView(
    val id: UUID,
    val language: String,
    /** Null while no stranger was matched. */
    val opponent: String?,
    val opponentRating: Int?,
    val myRating: Int,
    val invited: Boolean,
    val iStarted: Boolean,
    val action: DuelAction,
    /** The categories to choose from, when [action] is CHOOSE. */
    val offered: List<CategoryChoice>,
    /** Only what the reader answered, and the opponent's answers to the same. */
    val legs: List<LegView>,
    val myScore: Int,
    val opponentScore: Int,
    val outcome: DuelOutcome?,
    val ratingChange: Int?,
    val forfeited: Boolean,
    /** When whoever's turn it is loses by waiting. */
    val deadline: OffsetDateTime?,
    val createdAt: OffsetDateTime,
    val movedAt: OffsetDateTime,
)

/** A question being answered: its answers in this player's order, and the time left for it. */
data class QuestionView(
    val leg: Int,
    val slot: Int,
    val category: String,
    val question: String,
    val answers: List<String>,
    val seconds: Int,
    val remainingMillis: Long,
)

/** The opponent's answer to the same question, shown in the reader's order; [choice] none when their time ran out. */
data class OpponentAnswer(val choice: Int?, val right: Boolean)

/** What came of an answer: the right one's place, and the opponent's answer where they gave it already. */
data class Reveal(val leg: Int, val slot: Int, val choice: Int?, val correct: Int, val right: Boolean, val opponent: OpponentAnswer?, val duel: DuelView)

data class QuizProfile(val rating: Int, val duels: Int, val rank: Int?, val mail: Boolean, val languages: List<String>, val opponents: List<String>)

data class QuizSettings(val mail: Boolean)

data class RankEntry(val rank: Int, val username: String, val rating: Int, val duels: Int, val mine: Boolean)

data class Ranking(val top: List<RankEntry>, val mine: RankEntry?)

/**
 * The duels: two legs of five timed questions. The first player chooses a category of four and
 * answers; the second answers the same and sees the first's answers, chooses the second leg's
 * category of four others and answers; then the first answers that and the duel ends. Ratings
 * change as in chess (Elo), the number of right answers deciding.
 */
@Service
class QuizDuels(
    private val dsl: DSLContext,
    private val userStore: UserStore,
    private val bank: QuizBank,
    private val messages: QuizMessages,
) {
    private val random = Random.Default

    @Transactional
    fun start(userId: UUID, request: StartDuelRequest): DuelView {
        val me = userStore.requiredUser(userId)
        val language = request.language.trim().lowercase()
        require(language in bank.languages()) { "There are no questions in this language yet." }
        val running = dsl.fetchCount(
            QUIZ_DUELS,
            QUIZ_DUELS.STATUS.`in`(DuelStatus.OPEN.name, DuelStatus.ACTIVE.name).and(QUIZ_DUELS.FIRST_ID.eq(userId).or(QUIZ_DUELS.SECOND_ID.eq(userId))),
        )
        if (running >= MAX_RUNNING) throw ResponseStatusException(HttpStatus.CONFLICT, "Finish some of your duels first.")
        val rating = rating(userId)
        val named = request.opponent?.trim()?.takeIf { it.isNotEmpty() }
        if (named == null) match(userId, language, rating)?.let { return view(userId, it) }
        val opponent = named?.let { name ->
            userStore.findByUsername(name)?.takeIf { !it.admin }
                ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "There is no player of that name.")
        }
        if (opponent?.id == me.id) throw IllegalArgumentException("You cannot duel yourself.")
        val id = UUID.randomUUID()
        val now = now()
        dsl.insertInto(QUIZ_DUELS)
            .set(QUIZ_DUELS.ID, id)
            .set(QUIZ_DUELS.LANGUAGE, language)
            .set(QUIZ_DUELS.FIRST_ID, userId)
            .set(QUIZ_DUELS.SECOND_ID, opponent?.id)
            .set(QUIZ_DUELS.INVITED, opponent != null)
            .set(QUIZ_DUELS.STATUS, (if (opponent != null) DuelStatus.ACTIVE else DuelStatus.OPEN).name)
            .set(QUIZ_DUELS.TURN, 1.toShort())
            .set(QUIZ_DUELS.FIRST_RATING, rating)
            .set(QUIZ_DUELS.CREATED_AT, now)
            .set(QUIZ_DUELS.MOVED_AT, now)
            .execute()
        offer(id, 1, language, null)
        return view(userId, id)
    }

    /**
     * A stranger's duel that waits for a second player, in [language], whose first player's rating
     * is close to [rating]: the longer one waited, the further it may be.
     */
    private fun match(userId: UUID, language: String, rating: Int): UUID? {
        val candidates = dsl.selectFrom(QUIZ_DUELS)
            .where(
                QUIZ_DUELS.STATUS.eq(DuelStatus.OPEN.name),
                QUIZ_DUELS.LANGUAGE.eq(language),
                QUIZ_DUELS.TURN.eq(2.toShort()),
                QUIZ_DUELS.SECOND_ID.isNull,
                QUIZ_DUELS.FIRST_ID.ne(userId),
            )
            .orderBy(DSL.abs(QUIZ_DUELS.FIRST_RATING.minus(rating)), QUIZ_DUELS.MOVED_AT)
            .limit(MATCH_CANDIDATES)
            .forUpdate().skipLocked()
            .fetch()
        val now = now()
        val chosen = candidates.firstOrNull { duel ->
            val waitedHours = Duration.between(duel.movedAt, now).toHours()
            abs(duel.firstRating!! - rating) <= MATCH_RANGE + waitedHours * MATCH_WIDENING
        } ?: return null
        dsl.update(QUIZ_DUELS)
            .set(QUIZ_DUELS.SECOND_ID, userId)
            .set(QUIZ_DUELS.STATUS, DuelStatus.ACTIVE.name)
            .set(QUIZ_DUELS.MOVED_AT, now)
            .where(QUIZ_DUELS.ID.eq(chosen.id))
            .execute()
        return chosen.id
    }

    @Transactional
    fun choose(userId: UUID, duelId: UUID, categoryId: UUID): DuelView {
        val duel = locked(duelId)
        val player = playerOf(duel, userId)
        val state = state(duel)
        if (state.action(player) != DuelAction.CHOOSE) throw ResponseStatusException(HttpStatus.CONFLICT, "There is no category to choose now.")
        val leg = state.nextLeg(player)!!
        val offered = dsl.select(QUIZ_LEGS.OFFERED).from(QUIZ_LEGS).where(QUIZ_LEGS.DUEL_ID.eq(duelId), QUIZ_LEGS.LEG.eq(leg.toShort())).fetchSingle(QUIZ_LEGS.OFFERED)!!
        require(categoryId.toString() in offered.split(',')) { "Choose one of the categories offered." }
        val questions = draw(categoryId, listOfNotNull(duel.firstId, duel.secondId))
        if (questions.size < QUESTIONS_PER_LEG) throw ResponseStatusException(HttpStatus.CONFLICT, "This category has too few questions now.")
        dsl.update(QUIZ_LEGS)
            .set(QUIZ_LEGS.CATEGORY_ID, categoryId)
            .set(QUIZ_LEGS.QUESTIONS, questions.joinToString(","))
            .where(QUIZ_LEGS.DUEL_ID.eq(duelId), QUIZ_LEGS.LEG.eq(leg.toShort()))
            .execute()
        return view(userId, duelId)
    }

    /**
     * The question to answer now: the one shown already and not yet answered, with the time it has
     * left, or the next one, its clock starting now. Asking again does not start it anew.
     */
    @Transactional
    fun question(userId: UUID, duelId: UUID): QuestionView {
        val duel = locked(duelId)
        val player = playerOf(duel, userId)
        val state = state(duel)
        if (state.action(player) != DuelAction.PLAY) throw ResponseStatusException(HttpStatus.CONFLICT, "There is no question for you now.")
        val leg = state.nextLeg(player)!!
        val questionIds = state.questions(leg)
        val shown = state.answers.firstOrNull { it.player!!.toInt() == player && it.leg!!.toInt() == leg && it.answeredAt == null }
            ?: run {
                val slot = state.answers.count { it.player!!.toInt() == player && it.leg!!.toInt() == leg }
                val order = (0..3).shuffled(random).joinToString("")
                dsl.newRecord(QUIZ_ANSWERS).apply {
                    this.duelId = duelId
                    this.leg = leg.toShort()
                    this.slot = slot.toShort()
                    this.player = player.toShort()
                    this.questionId = questionIds[slot]
                    this.shownOrder = order
                    this.shownAt = now()
                    insert()
                }
            }
        val question = dsl.selectFrom(QUIZ_QUESTIONS).where(QUIZ_QUESTIONS.ID.eq(shown.questionId)).fetchOne()
            ?: throw ResponseStatusException(HttpStatus.GONE, "This question was taken away.")
        val options = listOf(question.correct!!, question.wrong1!!, question.wrong2!!, question.wrong3!!)
        val elapsed = Duration.between(shown.shownAt, now()).toMillis()
        return QuestionView(
            leg, shown.slot!!.toInt(), state.category(leg)?.name.orEmpty(), question.question!!,
            shown.shownOrder!!.map { options[it.digitToInt()] }, SECONDS, (SECONDS * 1000L - elapsed).coerceAtLeast(0),
        )
    }

    @Transactional
    fun answer(userId: UUID, duelId: UUID, request: AnswerRequest): Reveal {
        val duel = locked(duelId)
        val player = playerOf(duel, userId)
        val record = dsl.selectFrom(QUIZ_ANSWERS)
            .where(
                QUIZ_ANSWERS.DUEL_ID.eq(duelId), QUIZ_ANSWERS.LEG.eq(request.leg.toShort()),
                QUIZ_ANSWERS.SLOT.eq(request.slot.toShort()), QUIZ_ANSWERS.PLAYER.eq(player.toShort()),
            )
            .fetchOne() ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "This question was not shown to you.")
        if (record.answeredAt != null) throw ResponseStatusException(HttpStatus.CONFLICT, "You answered this question already.")
        require(request.choice == null || request.choice in 0..3) { "An answer is one of four." }
        val now = now()
        val elapsed = Duration.between(record.shownAt, now).toMillis()
        val inTime = elapsed <= SECONDS * 1000L + GRACE_MILLIS
        val answer = request.choice?.takeIf { inTime }?.let { record.shownOrder!![it].digitToInt() }
        dsl.update(QUIZ_ANSWERS)
            .set(QUIZ_ANSWERS.ANSWER, answer?.toShort())
            .set(QUIZ_ANSWERS.ANSWERED_AT, now)
            .set(QUIZ_ANSWERS.MILLIS, elapsed.coerceAtMost(SECONDS * 1000L).toInt())
            .where(QUIZ_ANSWERS.DUEL_ID.eq(duelId), QUIZ_ANSWERS.LEG.eq(record.leg), QUIZ_ANSWERS.SLOT.eq(record.slot), QUIZ_ANSWERS.PLAYER.eq(record.player))
            .execute()
        dsl.update(QUIZ_QUESTIONS)
            .set(QUIZ_QUESTIONS.ASKED, QUIZ_QUESTIONS.ASKED.plus(1))
            .set(QUIZ_QUESTIONS.ANSWERED_RIGHT, QUIZ_QUESTIONS.ANSWERED_RIGHT.plus(if (answer == 0) 1 else 0))
            .where(QUIZ_QUESTIONS.ID.eq(record.questionId))
            .execute()
        advance(duel, player, request.leg)
        val other = dsl.selectFrom(QUIZ_ANSWERS)
            .where(
                QUIZ_ANSWERS.DUEL_ID.eq(duelId), QUIZ_ANSWERS.LEG.eq(record.leg), QUIZ_ANSWERS.SLOT.eq(record.slot),
                QUIZ_ANSWERS.PLAYER.eq((3 - player).toShort()), QUIZ_ANSWERS.ANSWERED_AT.isNotNull,
            )
            .fetchOne()
        val order = record.shownOrder!!.map { it.digitToInt() }
        return Reveal(
            request.leg, request.slot, if (answer == null) null else request.choice, order.indexOf(0), answer == 0,
            other?.let { OpponentAnswer(it.answer?.let { theirs -> order.indexOf(theirs.toInt()) }, it.answer?.toInt() == 0) },
            view(userId, duelId),
        )
    }

    /** After [player] answered in [leg]: the next leg's categories, the other's turn, or the end. */
    private fun advance(duel: QuizDuelsRecord, player: Int, leg: Int) {
        val state = state(locked(duel.id!!))
        if (state.answered(player, leg) < QUESTIONS_PER_LEG) return
        when {
            player == 1 && leg == 1 -> passTurn(duel, 2)
            player == 2 && leg == 1 -> offer(duel.id!!, 2, duel.language!!, state.categoryId(1))
            player == 2 && leg == 2 -> passTurn(duel, 1)
            else -> finish(duel.id!!, actor = 1)
        }
    }

    private fun passTurn(duel: QuizDuelsRecord, to: Int) {
        dsl.update(QUIZ_DUELS).set(QUIZ_DUELS.TURN, to.toShort()).set(QUIZ_DUELS.MOVED_AT, now()).where(QUIZ_DUELS.ID.eq(duel.id)).execute()
        val recipient = if (to == 1) duel.firstId else duel.secondId
        val from = if (to == 1) duel.secondId else duel.firstId
        // A stranger is told once matched and done; until then nobody waits for them.
        if (recipient != null) messages.turn(recipient, duel.id!!, name(from))
        if (from != null) messages.forget(from, duel.id!!)
    }

    /** Gives up: the other wins. A duel nobody joined yet, or an invitation not yet played, just ends. */
    @Transactional
    fun giveUp(userId: UUID, duelId: UUID): DuelView {
        val duel = locked(duelId)
        val player = playerOf(duel, userId)
        if (duel.status !in setOf(DuelStatus.OPEN.name, DuelStatus.ACTIVE.name)) throw ResponseStatusException(HttpStatus.CONFLICT, "This duel is over.")
        val state = state(duel)
        val unplayedInvitation = duel.invited == true && player == 2 && state.answered(2, 1) == 0 && state.answered(2, 2) == 0
        if (duel.secondId == null || unplayedInvitation) {
            decline(duelId)
            if (unplayedInvitation) duel.firstId?.let { messages.result(it, duelId, "DECLINED", name(duel.secondId)) }
            messages.forget(userId, duelId)
        } else {
            finish(duelId, winner = 3 - player, forfeited = true, actor = player)
        }
        return view(userId, duelId)
    }

    private fun decline(duelId: UUID) {
        dsl.update(QUIZ_DUELS)
            .set(QUIZ_DUELS.STATUS, DuelStatus.DECLINED.name)
            .setNull(QUIZ_DUELS.TURN)
            .set(QUIZ_DUELS.FINISHED_AT, now())
            .where(QUIZ_DUELS.ID.eq(duelId))
            .execute()
    }

    /**
     * Ends a duel: by the right answers, or with [winner] given when one gave up or waited too long.
     * Both ratings change as in chess; the one not [actor] is told.
     */
    private fun finish(duelId: UUID, winner: Int? = null, forfeited: Boolean = false, actor: Int?) {
        val duel = locked(duelId)
        val state = state(duel)
        val first = state.score(1)
        val second = state.score(2)
        val won = winner ?: when {
            first > second -> 1
            second > first -> 2
            else -> null
        }
        val firstRating = duel.firstId?.let { rating(it) } ?: duel.firstRating!!
        val secondRating = duel.secondId?.let { rating(it) } ?: firstRating
        val change = eloChange(firstRating, secondRating, when (won) { 1 -> 1.0; 2 -> 0.0; else -> 0.5 })
        listOf(duel.firstId to change, duel.secondId to -change).forEach { (id, delta) ->
            if (id != null) {
                dsl.update(USERS)
                    .set(USERS.QUIZ_RATING, USERS.QUIZ_RATING.plus(delta))
                    .set(USERS.QUIZ_DUELS, USERS.QUIZ_DUELS.plus(1))
                    .where(USERS.ID.eq(id))
                    .execute()
            }
        }
        dsl.update(QUIZ_DUELS)
            .set(QUIZ_DUELS.STATUS, DuelStatus.FINISHED.name)
            .setNull(QUIZ_DUELS.TURN)
            .set(QUIZ_DUELS.WINNER, won?.toShort())
            .set(QUIZ_DUELS.FIRST_CHANGE, change)
            .set(QUIZ_DUELS.SECOND_CHANGE, -change)
            .set(QUIZ_DUELS.FORFEITED, forfeited)
            .set(QUIZ_DUELS.FINISHED_AT, now())
            .where(QUIZ_DUELS.ID.eq(duelId))
            .execute()
        listOf(1 to duel.firstId, 2 to duel.secondId).forEach { (player, id) ->
            if (id == null) return@forEach
            if (player == actor) {
                messages.forget(id, duelId)
            } else {
                val outcome = when (won) { null -> DuelOutcome.DRAW; player -> DuelOutcome.WON; else -> DuelOutcome.LOST }
                messages.result(id, duelId, outcome.name, name(if (player == 1) duel.secondId else duel.firstId))
            }
        }
    }

    /** Turns that waited too long: whose turn it was loses; an invitation never played, and a stranger's duel nobody joined, just end. */
    @Scheduled(initialDelayString = "PT2M", fixedDelayString = "PT30M")
    @Transactional
    fun expire() {
        val now = now()
        dsl.select(QUIZ_DUELS.ID).from(QUIZ_DUELS)
            .where(QUIZ_DUELS.STATUS.`in`(DuelStatus.OPEN.name, DuelStatus.ACTIVE.name), QUIZ_DUELS.MOVED_AT.lt(now.minus(TURN_TIME)))
            .fetch(QUIZ_DUELS.ID)
            .forEach { id ->
                val duel = locked(id!!)
                val state = state(duel)
                when {
                    duel.status == DuelStatus.OPEN.name && duel.turn?.toInt() == 2 && duel.movedAt!!.isAfter(now.minus(MATCH_TIME)) -> Unit
                    duel.secondId == null -> decline(id)
                    duel.invited == true && duel.turn?.toInt() == 2 && state.answered(2, 1) == 0 -> {
                        decline(id)
                        duel.firstId?.let { messages.result(it, id, "DECLINED", name(duel.secondId)) }
                        messages.forget(duel.secondId!!, id)
                    }
                    else -> finish(id, winner = 3 - duel.turn!!.toInt(), forfeited = true, actor = null)
                }
            }
    }

    @Transactional(readOnly = true)
    fun duel(userId: UUID, duelId: UUID): DuelView {
        val duel = dsl.selectFrom(QUIZ_DUELS).where(QUIZ_DUELS.ID.eq(duelId)).fetchOne() ?: throw notFound()
        playerOf(duel, userId)
        return view(userId, duelId)
    }

    /** The reader's duels: those running, whose turn first, then the last few that ended; [history] has them all. */
    @Transactional(readOnly = true)
    fun duels(userId: UUID): List<DuelView> {
        val mine = QUIZ_DUELS.FIRST_ID.eq(userId).or(QUIZ_DUELS.SECOND_ID.eq(userId))
        val running = dsl.select(QUIZ_DUELS.ID).from(QUIZ_DUELS)
            .where(mine, QUIZ_DUELS.STATUS.`in`(DuelStatus.OPEN.name, DuelStatus.ACTIVE.name))
            .orderBy(QUIZ_DUELS.MOVED_AT.desc())
            .fetch(QUIZ_DUELS.ID)
        val ended = dsl.select(QUIZ_DUELS.ID).from(QUIZ_DUELS)
            .where(mine, QUIZ_DUELS.STATUS.`in`(DuelStatus.FINISHED.name, DuelStatus.DECLINED.name))
            .orderBy(QUIZ_DUELS.FINISHED_AT.desc())
            .limit(ENDED_LISTED)
            .fetch(QUIZ_DUELS.ID)
        val order = listOf(DuelAction.CHOOSE, DuelAction.PLAY, DuelAction.WAIT, DuelAction.MATCHING)
        return running.map { view(userId, it!!, rows = false) }.sortedBy { order.indexOf(it.action) } +
            ended.map { view(userId, it!!, rows = false) }
    }

    /** Every duel the reader finished or that ended, newest first, page by page. */
    @Transactional(readOnly = true)
    fun history(userId: UUID, page: Int, size: Int): PageResponse<DuelView> {
        val where = QUIZ_DUELS.FIRST_ID.eq(userId).or(QUIZ_DUELS.SECOND_ID.eq(userId))
            .and(QUIZ_DUELS.STATUS.`in`(DuelStatus.FINISHED.name, DuelStatus.DECLINED.name))
        val pageSize = size.coerceIn(1, 50)
        val current = page.coerceAtLeast(1)
        val total = dsl.fetchCount(QUIZ_DUELS, where).toLong()
        val items = dsl.select(QUIZ_DUELS.ID).from(QUIZ_DUELS).where(where)
            .orderBy(QUIZ_DUELS.FINISHED_AT.desc())
            .limit(pageSize).offset((current - 1) * pageSize)
            .fetch(QUIZ_DUELS.ID)
            .map { view(userId, it!!, rows = false) }
        return PageResponse(items, current, pageSize, total, ((total + pageSize - 1) / pageSize).toInt())
    }

    @Transactional(readOnly = true)
    fun profile(userId: UUID): QuizProfile {
        val user = dsl.select(USERS.QUIZ_RATING, USERS.QUIZ_DUELS, USERS.QUIZ_MAIL, USERS.SCORES_PUBLIC).from(USERS).where(USERS.ID.eq(userId)).fetchOne()
            ?: throw ResponseStatusException(HttpStatus.UNAUTHORIZED)
        val rank = if (user[USERS.QUIZ_DUELS]!! > 0) {
            dsl.fetchCount(USERS, ranked().and(USERS.QUIZ_RATING.gt(user[USERS.QUIZ_RATING])).and(USERS.ID.ne(userId))) + 1
        } else {
            null
        }
        // The last opponents, for a rematch at a tap.
        val other = DSL.`when`(QUIZ_DUELS.FIRST_ID.eq(userId), QUIZ_DUELS.SECOND_ID).otherwise(QUIZ_DUELS.FIRST_ID)
        val recent = dsl.select(USERS.USERNAME, DSL.max(QUIZ_DUELS.CREATED_AT))
            .from(QUIZ_DUELS).join(USERS).on(USERS.ID.eq(other))
            .where(QUIZ_DUELS.FIRST_ID.eq(userId).or(QUIZ_DUELS.SECOND_ID.eq(userId)))
            .groupBy(USERS.USERNAME)
            .orderBy(DSL.max(QUIZ_DUELS.CREATED_AT).desc())
            .limit(RECENT_OPPONENTS)
            .fetch(USERS.USERNAME)
            .filterNotNull()
        return QuizProfile(user[USERS.QUIZ_RATING]!!, user[USERS.QUIZ_DUELS]!!, rank, user[USERS.QUIZ_MAIL]!!, bank.languages(), recent)
    }

    @Transactional
    fun settings(userId: UUID, settings: QuizSettings): QuizSettings {
        userStore.requiredUser(userId)
        dsl.update(USERS).set(USERS.QUIZ_MAIL, settings.mail).where(USERS.ID.eq(userId)).execute()
        return settings
    }

    /** The best rated of those who show their scores and finished a duel, and the reader's place. */
    @Transactional(readOnly = true)
    fun ranking(userId: UUID, limit: Int): Ranking {
        val top = dsl.select(USERS.ID, USERS.USERNAME, USERS.QUIZ_RATING, USERS.QUIZ_DUELS).from(USERS)
            .where(ranked())
            .orderBy(USERS.QUIZ_RATING.desc(), USERS.QUIZ_DUELS.desc(), USERS.USERNAME)
            .limit(limit.coerceIn(1, 100))
            .fetch()
        val entries = top.mapIndexed { index, row ->
            RankEntry(index + 1, row[USERS.USERNAME]!!, row[USERS.QUIZ_RATING]!!, row[USERS.QUIZ_DUELS]!!, row[USERS.ID] == userId)
        }
        val profile = profile(userId)
        val me = dsl.select(USERS.USERNAME).from(USERS).where(USERS.ID.eq(userId)).fetchSingle(USERS.USERNAME)!!
        val mine = profile.rank?.let { RankEntry(it, me, profile.rating, profile.duels, true) }
        return Ranking(entries, mine)
    }

    private fun ranked() = USERS.QUIZ_DUELS.gt(0).and(USERS.SCORES_PUBLIC.isTrue)

    // ---------------------------------------------------------------------------------------------

    /** Offers four categories for [leg], none of them [except]. */
    private fun offer(duelId: UUID, leg: Int, language: String, except: UUID?) {
        val categories = bank.playable(language).filter { it.id != except }.shuffled(random).take(OFFERED)
        dsl.insertInto(QUIZ_LEGS)
            .set(QUIZ_LEGS.DUEL_ID, duelId)
            .set(QUIZ_LEGS.LEG, leg.toShort())
            .set(QUIZ_LEGS.OFFERED, categories.joinToString(",") { it.id.toString() })
            .onConflictDoNothing()
            .execute()
    }

    /** Five questions of [categoryId], those [players] have not had before first. */
    private fun draw(categoryId: UUID, players: List<UUID>): List<UUID> {
        val answer = QUIZ_ANSWERS.`as`("seen_answer")
        val duel = QUIZ_DUELS.`as`("seen_duel")
        val seen = DSL.exists(
            DSL.selectOne().from(answer).join(duel).on(duel.ID.eq(answer.DUEL_ID))
                .where(answer.QUESTION_ID.eq(QUIZ_QUESTIONS.ID))
                .and(answer.PLAYER.eq(1.toShort()).and(duel.FIRST_ID.`in`(players)).or(answer.PLAYER.eq(2.toShort()).and(duel.SECOND_ID.`in`(players)))),
        )
        return dsl.select(QUIZ_QUESTIONS.ID).from(QUIZ_QUESTIONS)
            .where(QUIZ_QUESTIONS.CATEGORY_ID.eq(categoryId), QUIZ_QUESTIONS.STATUS.eq(QuestionStatus.ACTIVE.name))
            .orderBy(DSL.`when`(seen, 1).otherwise(0), DSL.rand())
            .limit(QUESTIONS_PER_LEG)
            .fetch(QUIZ_QUESTIONS.ID)
            .filterNotNull()
    }

    private fun view(userId: UUID, duelId: UUID, rows: Boolean = true): DuelView {
        val duel = dsl.selectFrom(QUIZ_DUELS).where(QUIZ_DUELS.ID.eq(duelId)).fetchSingle()
        val player = playerOf(duel, userId)
        val state = state(duel)
        val action = state.action(player)
        val opponentId = if (player == 1) duel.secondId else duel.firstId
        val over = duel.status == DuelStatus.FINISHED.name || duel.status == DuelStatus.DECLINED.name
        val questions = if (rows) {
            val ids = state.legs.flatMap { leg -> leg.questions?.split(',').orEmpty() }.map(UUID::fromString)
            dsl.selectFrom(QUIZ_QUESTIONS).where(QUIZ_QUESTIONS.ID.`in`(ids)).fetch().associateBy { it.id }
        } else {
            emptyMap()
        }
        val legs = if (!rows) emptyList() else (1..2).mapNotNull { leg ->
            val category = state.category(leg) ?: return@mapNotNull null
            val legRows = state.questions(leg).mapIndexedNotNull { slot, questionId ->
                val mine = state.answer(player, leg, slot)
                if (!over && mine?.answeredAt == null) return@mapIndexedNotNull null
                val question = questions[questionId] ?: return@mapIndexedNotNull null
                val options = listOf(question.correct, question.wrong1, question.wrong2, question.wrong3)
                fun given(record: QuizAnswersRecord?) = record?.takeIf { it.answeredAt != null }?.let { GivenAnswer(it.answer?.let { a -> options[a.toInt()] }, it.answer?.toInt() == 0) }
                QuestionRow(question.question!!, question.correct!!, given(mine), given(state.answer(3 - player, leg, slot)))
            }
            val chooser = if (leg == 1) duel.firstId else duel.secondId
            LegView(leg, chooser?.let { name(it) }, offeredIn(state, leg), category, legRows)
        }
        // The opponent's right answers, counted only where the reader answered too, until the end.
        val opponentScore = state.answers.count { theirs ->
            theirs.player!!.toInt() == 3 - player && theirs.answer?.toInt() == 0 &&
                (over || state.answer(player, theirs.leg!!.toInt(), theirs.slot!!.toInt())?.answeredAt != null)
        }
        val offered = if (action == DuelAction.CHOOSE) offeredIn(state, state.nextLeg(player)!!) else emptyList()
        val outcome = if (duel.status != DuelStatus.FINISHED.name) null else when (duel.winner?.toInt()) {
            null -> DuelOutcome.DRAW
            player -> DuelOutcome.WON
            else -> DuelOutcome.LOST
        }
        val myRating = rating(userId)
        return DuelView(
            duel.id!!, duel.language!!, opponentId?.let { name(it) }, opponentId?.let { rating(it) }, myRating, duel.invited!!, player == 1,
            action, offered, legs, state.score(player), opponentScore, outcome,
            if (player == 1) duel.firstChange else duel.secondChange, duel.forfeited!!,
            if (over || action == DuelAction.MATCHING) null else duel.movedAt!!.plus(TURN_TIME),
            duel.createdAt!!, duel.movedAt!!,
        )
    }

    /** The categories offered for [leg], in the order shown. */
    private fun offeredIn(state: DuelState, leg: Int): List<CategoryChoice> {
        val ids = state.legs.firstOrNull { it.leg!!.toInt() == leg }?.offered.orEmpty().split(',').filter { it.isNotEmpty() }.map(UUID::fromString)
        if (ids.isEmpty()) return emptyList()
        val categories = dsl.selectFrom(QUIZ_CATEGORIES).where(QUIZ_CATEGORIES.ID.`in`(ids)).fetch().associateBy { it.id }
        return ids.mapNotNull { id -> categories[id]?.let { CategoryChoice(id, it.name!!, it.icon!!) } }
    }

    private fun state(duel: QuizDuelsRecord) = DuelState(
        duel,
        dsl.selectFrom(QUIZ_LEGS).where(QUIZ_LEGS.DUEL_ID.eq(duel.id)).orderBy(QUIZ_LEGS.LEG).fetch().toList(),
        dsl.selectFrom(QUIZ_ANSWERS).where(QUIZ_ANSWERS.DUEL_ID.eq(duel.id)).fetch().toList(),
        { id -> dsl.selectFrom(QUIZ_CATEGORIES).where(QUIZ_CATEGORIES.ID.eq(id)).fetchOne()?.let { CategoryChoice(it.id!!, it.name!!, it.icon!!) } },
    )

    private fun locked(duelId: UUID): QuizDuelsRecord =
        dsl.selectFrom(QUIZ_DUELS).where(QUIZ_DUELS.ID.eq(duelId)).forUpdate().fetchOne() ?: throw notFound()

    /** 1 for the first player, 2 for the second; a duel of others is not found. */
    private fun playerOf(duel: QuizDuelsRecord, userId: UUID) = when (userId) {
        duel.firstId -> 1
        duel.secondId -> 2
        else -> throw notFound()
    }

    private fun rating(userId: UUID) = dsl.select(USERS.QUIZ_RATING).from(USERS).where(USERS.ID.eq(userId)).fetchOne(USERS.QUIZ_RATING) ?: DEFAULT_RATING

    private fun name(userId: UUID?) = userId?.let { dsl.select(USERS.USERNAME).from(USERS).where(USERS.ID.eq(it)).fetchOne(USERS.USERNAME) } ?: "?"

    private fun notFound() = ResponseStatusException(HttpStatus.NOT_FOUND, "Duel was not found.")

    private fun now() = OffsetDateTime.now(ZoneOffset.UTC)

    companion object {
        const val QUESTIONS_PER_LEG = 5
        const val OFFERED = 4
        /** The time for a question, and what the network may add to it. */
        const val SECONDS = 20
        const val GRACE_MILLIS = 3000L
        const val DEFAULT_RATING = 1200
        const val K_FACTOR = 32
        const val MAX_RUNNING = 30
        const val ENDED_LISTED = 5
        const val RECENT_OPPONENTS = 8
        const val MATCH_CANDIDATES = 50
        /** A stranger's rating may differ this much, and by more each hour their duel waited. */
        const val MATCH_RANGE = 200
        const val MATCH_WIDENING = 100
        val TURN_TIME: Duration = Duration.ofDays(3)
        /** How long a stranger's duel waits for someone to be matched. */
        val MATCH_TIME: Duration = Duration.ofDays(7)

        /** What the first player's rating changes by, [score] being 1 for a win, ½ for a draw; the second's changes by the opposite. */
        fun eloChange(first: Int, second: Int, score: Double): Int {
            val expected = 1.0 / (1.0 + 10.0.pow((second - first) / 400.0))
            return (K_FACTOR * (score - expected)).roundToInt()
        }
    }
}

/** A duel's legs and answers, and what follows from them. */
private class DuelState(
    val duel: QuizDuelsRecord,
    val legs: List<it.pieper.playlog.jooq.tables.records.QuizLegsRecord>,
    val answers: List<QuizAnswersRecord>,
    private val categoryOf: (UUID) -> CategoryChoice?,
) {
    fun answered(player: Int, leg: Int) = answers.count { it.player!!.toInt() == player && it.leg!!.toInt() == leg && it.answeredAt != null }

    fun done(player: Int, leg: Int) = answered(player, leg) >= QuizDuels.QUESTIONS_PER_LEG

    fun answer(player: Int, leg: Int, slot: Int) = answers.firstOrNull { it.player!!.toInt() == player && it.leg!!.toInt() == leg && it.slot!!.toInt() == slot }

    fun score(player: Int) = answers.count { it.player!!.toInt() == player && it.answer?.toInt() == 0 }

    private fun leg(leg: Int) = legs.firstOrNull { it.leg!!.toInt() == leg }

    fun categoryId(leg: Int) = leg(leg)?.categoryId

    fun category(leg: Int) = categoryId(leg)?.let(categoryOf)

    fun questions(leg: Int): List<UUID> = leg(leg)?.questions?.split(',')?.filter { it.isNotEmpty() }?.map(UUID::fromString).orEmpty()

    /** The leg [player] plays next: the first plays leg one, and leg two once the second played it; the second plays both in a row. */
    fun nextLeg(player: Int): Int? = if (player == 1) {
        when {
            !done(1, 1) -> 1
            done(2, 2) && !done(1, 2) -> 2
            else -> null
        }
    } else {
        when {
            duel.secondId == null -> null
            done(1, 1) && !done(2, 1) -> 1
            done(2, 1) && !done(2, 2) -> 2
            else -> null
        }
    }

    fun action(player: Int): DuelAction = when (duel.status) {
        DuelStatus.FINISHED.name -> DuelAction.FINISHED
        DuelStatus.DECLINED.name -> DuelAction.DECLINED
        else -> when {
            duel.turn?.toInt() != player -> if (duel.secondId == null) DuelAction.MATCHING else DuelAction.WAIT
            else -> {
                val leg = nextLeg(player)
                when {
                    leg == null -> DuelAction.WAIT
                    leg(leg)?.categoryId == null -> DuelAction.CHOOSE
                    else -> DuelAction.PLAY
                }
            }
        }
    }
}
