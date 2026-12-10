package it.pieper.playlog.quiz

import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.records.QuizRunsRecord
import it.pieper.playlog.jooq.tables.references.QUIZ_ANSWERS
import it.pieper.playlog.jooq.tables.references.QUIZ_CATEGORIES
import it.pieper.playlog.jooq.tables.references.QUIZ_DUELS
import it.pieper.playlog.jooq.tables.references.QUIZ_QUESTIONS
import it.pieper.playlog.jooq.tables.references.QUIZ_RUNS
import it.pieper.playlog.jooq.tables.references.QUIZ_RUN_ANSWERS
import it.pieper.playlog.jooq.tables.references.USERS
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import kotlin.math.abs
import kotlin.random.Random

data class StartClimbRequest(val language: String)

data class ClimbChoiceRequest(val categoryId: UUID)

data class ClimbAnswerRequest(val step: Int, val choice: Int?)

/** A run: its score so far, the two categories to choose from next, or the question open now. */
data class ClimbView(
    val id: UUID,
    val language: String,
    val score: Int,
    val over: Boolean,
    val offered: List<CategoryChoice>,
    /** The question shown and not yet answered, e.g. after a reload. */
    val question: QuestionView?,
    /** The reader's best run in this language before this one. */
    val best: Int,
    /** Every question was asked: the run ended without a wrong answer. */
    val exhausted: Boolean,
)

data class ClimbReveal(val choice: Int?, val correct: Int, val right: Boolean, val run: ClimbView)

data class ClimbEntry(val rank: Int, val username: String, val score: Int, val mine: Boolean)

data class ClimbBest(val language: String, val top: List<ClimbEntry>, val mine: ClimbEntry?)

/**
 * The climb: Quiz Fight alone, for visitors too. A visitor's run belongs to no account: its id,
 * which only they were given, is what they hold it by; it never counts among the best. Before each question the player picks one of two categories; the
 * further the run gets, the harder the question, by how often it was answered right. The first
 * wrong answer ends it. A run never asks a question twice, and prefers what the player has not had.
 */
@Service
class QuizClimb(private val dsl: DSLContext, private val userStore: UserStore, private val bank: QuizBank) {
    /** The languages that can be played, for visitors as well. */
    fun languages() = bank.languages()

    private val random = Random.Default

    /** Starts a run in [language]; one the account still has running ends as it stands. A visitor's ([userId] none) belongs to no account. */
    @Transactional
    fun start(userId: UUID?, language: String): ClimbView {
        userId?.let { userStore.requiredUser(it) }
        val code = language.trim().lowercase()
        require(code in bank.languages()) { "There are no questions in this language yet." }
        if (userId != null) {
            dsl.update(QUIZ_RUNS).set(QUIZ_RUNS.STATUS, OVER).set(QUIZ_RUNS.ENDED_AT, now())
                .where(QUIZ_RUNS.USER_ID.eq(userId), QUIZ_RUNS.STATUS.eq(RUNNING))
                .execute()
        }
        val id = UUID.randomUUID()
        dsl.insertInto(QUIZ_RUNS)
            .set(QUIZ_RUNS.ID, id)
            .set(QUIZ_RUNS.USER_ID, userId)
            .set(QUIZ_RUNS.LANGUAGE, code)
            .set(QUIZ_RUNS.CREATED_AT, now())
            .execute()
        offerNext(locked(userId, id))
        return view(userId, id)
    }

    /** The run still going, if any, to carry on with. */
    @Transactional
    fun current(userId: UUID): ClimbView? {
        val id = dsl.select(QUIZ_RUNS.ID).from(QUIZ_RUNS).where(QUIZ_RUNS.USER_ID.eq(userId), QUIZ_RUNS.STATUS.eq(RUNNING))
            .orderBy(QUIZ_RUNS.CREATED_AT.desc()).limit(1).fetchOne(QUIZ_RUNS.ID) ?: return null
        return view(userId, id)
    }

    @Transactional
    fun run(userId: UUID?, runId: UUID): ClimbView {
        locked(userId, runId)
        return view(userId, runId)
    }

    /** Takes [categoryId], one of the two offered, and shows its question; the clock starts now. */
    @Transactional
    fun choose(userId: UUID?, runId: UUID, categoryId: UUID): ClimbView {
        val run = locked(userId, runId)
        if (run.status != RUNNING) throw ResponseStatusException(HttpStatus.CONFLICT, "This run is over.")
        if (open(runId) != null) return view(userId, runId)
        require(categoryId.toString() in run.offered!!.split(',')) { "Choose one of the categories offered." }
        val questionId = pick(userId, runId, categoryId, run.score!!)
            ?: throw ResponseStatusException(HttpStatus.CONFLICT, "This category has too few questions now.")
        val step = dsl.fetchCount(QUIZ_RUN_ANSWERS, QUIZ_RUN_ANSWERS.RUN_ID.eq(runId))
        dsl.insertInto(QUIZ_RUN_ANSWERS)
            .set(QUIZ_RUN_ANSWERS.RUN_ID, runId)
            .set(QUIZ_RUN_ANSWERS.STEP, step.toShort())
            .set(QUIZ_RUN_ANSWERS.QUESTION_ID, questionId)
            .set(QUIZ_RUN_ANSWERS.CATEGORY_ID, categoryId)
            .set(QUIZ_RUN_ANSWERS.SHOWN_ORDER, (0..3).shuffled(random).joinToString(""))
            .set(QUIZ_RUN_ANSWERS.SHOWN_AT, now())
            .execute()
        dsl.update(QUIZ_RUNS).set(QUIZ_RUNS.OFFERED, "").where(QUIZ_RUNS.ID.eq(runId)).execute()
        return view(userId, runId)
    }

    @Transactional
    fun answer(userId: UUID?, runId: UUID, request: ClimbAnswerRequest): ClimbReveal {
        val run = locked(userId, runId)
        val shown = open(runId)
        if (run.status != RUNNING || shown == null || shown.step!!.toInt() != request.step) {
            throw ResponseStatusException(HttpStatus.CONFLICT, "You answered this question already.")
        }
        require(request.choice == null || request.choice in 0..3) { "An answer is one of four." }
        val now = now()
        val elapsed = Duration.between(shown.shownAt, now).toMillis()
        val inTime = elapsed <= QuizDuels.SECONDS * 1000L + QuizDuels.GRACE_MILLIS
        val answer = request.choice?.takeIf { inTime }?.let { shown.shownOrder!![it].digitToInt() }
        dsl.update(QUIZ_RUN_ANSWERS)
            .set(QUIZ_RUN_ANSWERS.ANSWER, answer?.toShort())
            .set(QUIZ_RUN_ANSWERS.ANSWERED_AT, now)
            .set(QUIZ_RUN_ANSWERS.MILLIS, elapsed.coerceAtMost(QuizDuels.SECONDS * 1000L).toInt())
            .where(QUIZ_RUN_ANSWERS.RUN_ID.eq(runId), QUIZ_RUN_ANSWERS.STEP.eq(shown.step))
            .execute()
        dsl.update(QUIZ_QUESTIONS)
            .set(QUIZ_QUESTIONS.ASKED, QUIZ_QUESTIONS.ASKED.plus(1))
            .set(QUIZ_QUESTIONS.ANSWERED_RIGHT, QUIZ_QUESTIONS.ANSWERED_RIGHT.plus(if (answer == 0) 1 else 0))
            .where(QUIZ_QUESTIONS.ID.eq(shown.questionId))
            .execute()
        if (answer == 0) {
            dsl.update(QUIZ_RUNS).set(QUIZ_RUNS.SCORE, QUIZ_RUNS.SCORE.plus(1)).where(QUIZ_RUNS.ID.eq(runId)).execute()
            offerNext(locked(userId, runId))
        } else {
            end(runId)
        }
        val order = shown.shownOrder!!.map { it.digitToInt() }
        return ClimbReveal(if (answer == null) null else request.choice, order.indexOf(0), answer == 0, view(userId, runId))
    }

    /** The best runs in [language], each player's best once, of those who show their scores; and the reader's. */
    @Transactional(readOnly = true)
    fun best(userId: UUID?, language: String, limit: Int): ClimbBest {
        val best = DSL.max(QUIZ_RUNS.SCORE).`as`("best")
        val rows = dsl.select(QUIZ_RUNS.USER_ID, USERS.USERNAME, USERS.SCORES_PUBLIC, best)
            .from(QUIZ_RUNS).join(USERS).on(USERS.ID.eq(QUIZ_RUNS.USER_ID))
            .where(QUIZ_RUNS.LANGUAGE.eq(language), QUIZ_RUNS.STATUS.eq(OVER), QUIZ_RUNS.SCORE.gt(0))
            .groupBy(QUIZ_RUNS.USER_ID, USERS.USERNAME, USERS.SCORES_PUBLIC)
            .orderBy(best.desc(), USERS.USERNAME)
            .fetch()
        val shown = rows.filter { it[USERS.SCORES_PUBLIC] == true }
        val top = shown.take(limit.coerceIn(1, 50)).mapIndexed { index, row ->
            ClimbEntry(index + 1, row[USERS.USERNAME]!!, row[best]!!, row[QUIZ_RUNS.USER_ID] == userId)
        }
        val mine = rows.firstOrNull { it[QUIZ_RUNS.USER_ID] == userId }?.let { row ->
            ClimbEntry(shown.count { it[QUIZ_RUNS.USER_ID] != userId && it[best]!! > row[best]!! } + 1, row[USERS.USERNAME]!!, row[best]!!, true)
        }
        return ClimbBest(language, top, mine)
    }

    // ---------------------------------------------------------------------------------------------

    /** Offers two categories that still have questions for this run; with none left, the run is won out. */
    private fun offerNext(run: QuizRunsRecord) {
        val asked = askedIn(run.id!!)
        val categories = bank.playable(run.language).filter { remaining(it.id, asked) > 0 }.shuffled(random).take(OFFERED)
        if (categories.isEmpty()) {
            end(run.id!!)
            return
        }
        dsl.update(QUIZ_RUNS).set(QUIZ_RUNS.OFFERED, categories.joinToString(",") { it.id.toString() }).where(QUIZ_RUNS.ID.eq(run.id)).execute()
    }

    private fun end(runId: UUID) {
        dsl.update(QUIZ_RUNS).set(QUIZ_RUNS.STATUS, OVER).set(QUIZ_RUNS.ENDED_AT, now()).set(QUIZ_RUNS.OFFERED, "").where(QUIZ_RUNS.ID.eq(runId)).execute()
    }

    private fun askedIn(runId: UUID): Set<UUID> =
        dsl.select(QUIZ_RUN_ANSWERS.QUESTION_ID).from(QUIZ_RUN_ANSWERS).where(QUIZ_RUN_ANSWERS.RUN_ID.eq(runId)).fetch(QUIZ_RUN_ANSWERS.QUESTION_ID).filterNotNull().toSet()

    private fun remaining(categoryId: UUID, asked: Set<UUID>) =
        dsl.fetchCount(QUIZ_QUESTIONS, active(categoryId).and(if (asked.isEmpty()) DSL.noCondition() else QUIZ_QUESTIONS.ID.notIn(asked)))

    private fun active(categoryId: UUID) = QUIZ_QUESTIONS.CATEGORY_ID.eq(categoryId).and(QUIZ_QUESTIONS.STATUS.eq(QuestionStatus.ACTIVE.name))

    /**
     * A question of [categoryId] not yet asked in this run, as hard as [score] asks for: the share
     * answered right falls from 90 % towards 20 % as the run climbs. What the player had before, in
     * a run or a duel, comes last; a question answered rarely counts as middling.
     */
    private fun pick(userId: UUID?, runId: UUID, categoryId: UUID, score: Int): UUID? {
        val asked = askedIn(runId)
        val candidates = dsl.select(QUIZ_QUESTIONS.ID, QUIZ_QUESTIONS.ASKED, QUIZ_QUESTIONS.ANSWERED_RIGHT).from(QUIZ_QUESTIONS)
            .where(active(categoryId)).fetch()
            .filter { it[QUIZ_QUESTIONS.ID] !in asked }
        if (candidates.isEmpty()) return null
        val seen = seenBefore(userId, candidates.mapNotNull { it[QUIZ_QUESTIONS.ID] })
        val target = (START_RATE - STEP_RATE * score).coerceAtLeast(MIN_RATE)
        return candidates.minByOrNull { row ->
            val times = row[QUIZ_QUESTIONS.ASKED]!!
            val rate = if (times < KNOWN_AFTER) UNKNOWN_RATE else row[QUIZ_QUESTIONS.ANSWERED_RIGHT]!!.toDouble() / times
            (if (row[QUIZ_QUESTIONS.ID] in seen) SEEN_PENALTY else 0.0) + abs(rate - target) + random.nextDouble() * JITTER
        }?.get(QUIZ_QUESTIONS.ID)
    }

    private fun seenBefore(userId: UUID?, questions: List<UUID>): Set<UUID> {
        if (userId == null) return emptySet()
        val inRuns = dsl.selectDistinct(QUIZ_RUN_ANSWERS.QUESTION_ID).from(QUIZ_RUN_ANSWERS)
            .join(QUIZ_RUNS).on(QUIZ_RUNS.ID.eq(QUIZ_RUN_ANSWERS.RUN_ID))
            .where(QUIZ_RUNS.USER_ID.eq(userId), QUIZ_RUN_ANSWERS.QUESTION_ID.`in`(questions))
            .fetch(QUIZ_RUN_ANSWERS.QUESTION_ID)
        val inDuels = dsl.selectDistinct(QUIZ_ANSWERS.QUESTION_ID).from(QUIZ_ANSWERS)
            .join(QUIZ_DUELS).on(QUIZ_DUELS.ID.eq(QUIZ_ANSWERS.DUEL_ID))
            .where(QUIZ_ANSWERS.QUESTION_ID.`in`(questions))
            .and(QUIZ_ANSWERS.PLAYER.eq(1.toShort()).and(QUIZ_DUELS.FIRST_ID.eq(userId)).or(QUIZ_ANSWERS.PLAYER.eq(2.toShort()).and(QUIZ_DUELS.SECOND_ID.eq(userId))))
            .fetch(QUIZ_ANSWERS.QUESTION_ID)
        return (inRuns + inDuels).filterNotNull().toSet()
    }

    private fun open(runId: UUID) =
        dsl.selectFrom(QUIZ_RUN_ANSWERS).where(QUIZ_RUN_ANSWERS.RUN_ID.eq(runId), QUIZ_RUN_ANSWERS.ANSWERED_AT.isNull).fetchOne()

    private fun locked(userId: UUID?, runId: UUID): QuizRunsRecord =
        dsl.selectFrom(QUIZ_RUNS).where(QUIZ_RUNS.ID.eq(runId), userId?.let { QUIZ_RUNS.USER_ID.eq(it) } ?: QUIZ_RUNS.USER_ID.isNull).forUpdate().fetchOne()
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "Run was not found.")

    private fun view(userId: UUID?, runId: UUID): ClimbView {
        val run = dsl.selectFrom(QUIZ_RUNS).where(QUIZ_RUNS.ID.eq(runId)).fetchSingle()
        val ids = run.offered!!.split(',').filter { it.isNotEmpty() }.map(UUID::fromString)
        val categories = if (ids.isEmpty()) emptyMap() else dsl.selectFrom(QUIZ_CATEGORIES).where(QUIZ_CATEGORIES.ID.`in`(ids)).fetch().associateBy { it.id }
        val offered = ids.mapNotNull { id -> categories[id]?.let { CategoryChoice(id, it.name!!, it.icon!!) } }
        val question = open(runId)?.let { shown ->
            val record = dsl.selectFrom(QUIZ_QUESTIONS).where(QUIZ_QUESTIONS.ID.eq(shown.questionId)).fetchOne() ?: return@let null
            val category = dsl.select(QUIZ_CATEGORIES.NAME).from(QUIZ_CATEGORIES).where(QUIZ_CATEGORIES.ID.eq(record.categoryId)).fetchOne(QUIZ_CATEGORIES.NAME)
            val options = listOf(record.correct!!, record.wrong1!!, record.wrong2!!, record.wrong3!!)
            val elapsed = Duration.between(shown.shownAt, now()).toMillis()
            QuestionView(
                0, shown.step!!.toInt(), category.orEmpty(), record.question!!, shown.shownOrder!!.map { options[it.digitToInt()] },
                QuizDuels.SECONDS, (QuizDuels.SECONDS * 1000L - elapsed).coerceAtLeast(0),
            )
        }
        val best = if (userId == null) 0 else dsl.select(DSL.max(QUIZ_RUNS.SCORE)).from(QUIZ_RUNS)
            .where(QUIZ_RUNS.USER_ID.eq(userId), QUIZ_RUNS.LANGUAGE.eq(run.language), QUIZ_RUNS.STATUS.eq(OVER), QUIZ_RUNS.ID.ne(runId))
            .fetchOne(0, Int::class.java) ?: 0
        val over = run.status == OVER
        val answers = dsl.select(QUIZ_RUN_ANSWERS.ANSWER, QUIZ_RUN_ANSWERS.ANSWERED_AT).from(QUIZ_RUN_ANSWERS).where(QUIZ_RUN_ANSWERS.RUN_ID.eq(runId)).fetch()
        val exhausted = over && answers.isNotEmpty() && answers.all { it[QUIZ_RUN_ANSWERS.ANSWER]?.toInt() == 0 }
        return ClimbView(run.id!!, run.language!!, run.score!!, over, offered, question, best, exhausted)
    }

    /** Visitors' runs go after a day. */
    @Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT1H")
    @Transactional
    fun forgetVisitors() {
        dsl.deleteFrom(QUIZ_RUNS).where(QUIZ_RUNS.USER_ID.isNull, QUIZ_RUNS.CREATED_AT.lt(now().minus(VISITOR_RUNS_KEPT))).execute()
    }

    private fun now() = OffsetDateTime.now(ZoneOffset.UTC)

    companion object {
        val VISITOR_RUNS_KEPT: Duration = Duration.ofDays(1)
        const val RUNNING = "RUNNING"
        const val OVER = "OVER"
        const val OFFERED = 2
        /** The share of right answers aimed at: from 90 % for the first question down by 5 points a question, to 20 %. */
        const val START_RATE = 0.9
        const val STEP_RATE = 0.05
        const val MIN_RATE = 0.2
        /** How often a question must have been answered before its share counts; before, it counts as this. */
        const val KNOWN_AFTER = 5
        const val UNKNOWN_RATE = 0.6
        const val SEEN_PENALTY = 10.0
        const val JITTER = 0.15
    }
}

/** Under /public: visitors climb as well; a signed-in player's token still names the account. */
@RestController
@RequestMapping("/public/quiz")
class QuizClimbController(private val climb: QuizClimb) {
    @GetMapping("/languages")
    fun languages() = climb.languages()

    @PostMapping("/climb")
    fun start(@AuthenticationPrincipal jwt: Jwt?, @RequestBody request: StartClimbRequest) = climb.start(jwt?.userId(), request.language)

    /** The account's run still going, or nothing; a visitor keeps the id of theirs. */
    @GetMapping("/climb/current")
    fun current(@AuthenticationPrincipal jwt: Jwt?): ResponseEntity<ClimbView> =
        jwt?.let { climb.current(it.userId()) }?.let { ResponseEntity.ok(it) } ?: ResponseEntity.noContent().build()

    @GetMapping("/climb/best")
    fun best(@AuthenticationPrincipal jwt: Jwt?, @RequestParam language: String, @RequestParam(defaultValue = "10") limit: Int) = climb.best(jwt?.userId(), language, limit)

    @GetMapping("/climb/{id}")
    fun run(@AuthenticationPrincipal jwt: Jwt?, @PathVariable id: UUID) = climb.run(jwt?.userId(), id)

    @PostMapping("/climb/{id}/category")
    fun choose(@AuthenticationPrincipal jwt: Jwt?, @PathVariable id: UUID, @RequestBody request: ClimbChoiceRequest) = climb.choose(jwt?.userId(), id, request.categoryId)

    @PostMapping("/climb/{id}/answer")
    fun answer(@AuthenticationPrincipal jwt: Jwt?, @PathVariable id: UUID, @RequestBody request: ClimbAnswerRequest) = climb.answer(jwt?.userId(), id, request)
}
