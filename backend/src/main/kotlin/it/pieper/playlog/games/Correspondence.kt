package it.pieper.playlog.games

import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.records.CorrespondenceMatchesRecord
import it.pieper.playlog.jooq.tables.references.CORRESPONDENCE_MATCHES
import it.pieper.playlog.jooq.tables.references.USERS
import it.pieper.playlog.notifications.NotificationService
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ArrayNode
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** A new game: of [game], dealt from [seed], waiting first for [waiting]; against [opponent] by name, or whoever opens its link. */
data class StartMatchRequest(val game: String, val seed: String, val waiting: List<Int>, val opponent: String? = null)

/**
 * A move by the reader: the [ply]th, so two moves sent at once cannot both count; what the game
 * waits for after it, and whether it ended it, and who won then (none for a draw), as the
 * browser worked out by the game's rules.
 */
data class MoveRequest(val ply: Int, val action: JsonNode, val waiting: List<Int>, val over: Boolean = false, val winner: Int? = null)

/** A game as one of its players sees it in the list; [you] is the reader's seat, -1 for someone who may take the open seat. */
data class MatchSummary(
    val id: UUID,
    val game: String,
    val status: String,
    val you: Int,
    val opponent: String?,
    val invited: Boolean,
    val yourTurn: Boolean,
    val waiting: List<Int>,
    val winner: Int?,
    val resigned: Int?,
    val ply: Int,
    val updatedAt: OffsetDateTime,
)

/** A whole game: its seed and moves, for the browser to replay; the names of both seats. */
data class MatchDetail(
    val summary: MatchSummary,
    val seed: String,
    val names: List<String?>,
    val moves: JsonNode,
    val createdAt: OffsetDateTime,
)

/** The reader's games: those running, the last ended, and whom they played lately, for a rematch at a tap. */
data class MatchList(val matches: List<MatchSummary>, val opponents: List<String>)

/**
 * Games of two by correspondence: the server keeps each game's seed and moves and whose move it
 * is, and tells the other player of their turn; the browsers replay the moves by the game's own
 * rules (the table's), so the server needs none of them and believes what they say of the end.
 */
@Service
class Correspondence(private val dsl: DSLContext, private val userStore: UserStore, private val notifications: NotificationService, private val json: ObjectMapper) {
    @Transactional(readOnly = true)
    fun list(userId: UUID): MatchList {
        userStore.requiredUser(userId)
        val mine = CORRESPONDENCE_MATCHES.HOST_ID.eq(userId).or(CORRESPONDENCE_MATCHES.GUEST_ID.eq(userId))
        val running = dsl.selectFrom(CORRESPONDENCE_MATCHES)
            .where(mine, CORRESPONDENCE_MATCHES.STATUS.`in`(OPEN, ACTIVE))
            .orderBy(CORRESPONDENCE_MATCHES.UPDATED_AT.desc()).fetch()
        val ended = dsl.selectFrom(CORRESPONDENCE_MATCHES)
            .where(mine, CORRESPONDENCE_MATCHES.STATUS.`in`(FINISHED, DECLINED))
            .orderBy(CORRESPONDENCE_MATCHES.UPDATED_AT.desc()).limit(ENDED_LISTED).fetch()
        val all = running + ended
        val names = names(all.flatMap { listOf(it.hostId, it.guestId) })
        val opponents = all.mapNotNull { opponentOf(it, userId) }.distinct().mapNotNull { names[it] }.take(OPPONENTS_LISTED)
        return MatchList(all.map { summary(it, userId, names) }, opponents)
    }

    @Transactional
    fun start(userId: UUID, request: StartMatchRequest): MatchDetail {
        val me = userStore.requiredUser(userId)
        require(request.game in GAMES) { "There is no such game of two." }
        require(SEED.matches(request.seed)) { "A seed is 4 to 40 letters or digits." }
        val waiting = waitingOf(request.waiting)
        val running = dsl.selectCount().from(CORRESPONDENCE_MATCHES)
            .where(CORRESPONDENCE_MATCHES.HOST_ID.eq(userId).or(CORRESPONDENCE_MATCHES.GUEST_ID.eq(userId)), CORRESPONDENCE_MATCHES.STATUS.`in`(OPEN, ACTIVE))
            .fetchSingle().value1()
        require(running < MAX_RUNNING) { "Finish some of your games first." }
        val named = request.opponent?.trim()?.takeIf { it.isNotEmpty() }
        val opponent = named?.let { name ->
            userStore.findByUsername(name)?.takeIf { !it.admin } ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "There is no player of that name.")
        }
        require(opponent?.id != me.id) { "You cannot play against yourself." }
        val now = now()
        val id = UUID.randomUUID()
        dsl.insertInto(CORRESPONDENCE_MATCHES)
            .set(CORRESPONDENCE_MATCHES.ID, id)
            .set(CORRESPONDENCE_MATCHES.GAME, request.game)
            .set(CORRESPONDENCE_MATCHES.SEED, request.seed)
            .set(CORRESPONDENCE_MATCHES.HOST_ID, userId)
            .set(CORRESPONDENCE_MATCHES.GUEST_ID, opponent?.id)
            .set(CORRESPONDENCE_MATCHES.INVITED, opponent != null)
            .set(CORRESPONDENCE_MATCHES.STATUS, if (opponent != null) ACTIVE else OPEN)
            .set(CORRESPONDENCE_MATCHES.WAITING, waiting)
            .set(CORRESPONDENCE_MATCHES.CREATED_AT, now)
            .set(CORRESPONDENCE_MATCHES.UPDATED_AT, now)
            .execute()
        // The one asked hears of it at once, also when the first move is the host's: they see the board.
        if (opponent != null) notifications.matchTurn(opponent.id, id, request.game, me.username)
        return detail(userId, id)
    }

    /** The game [matchId]: for its players, and for anyone signed in while its open seat waits for whoever opens the link. */
    @Transactional(readOnly = true)
    fun detail(userId: UUID, matchId: UUID): MatchDetail {
        userStore.requiredUser(userId)
        val match = find(matchId)
        val seat = seatOf(match, userId)
        if (seat < 0 && match.status != OPEN) throw notFound()
        val names = names(listOf(match.hostId, match.guestId))
        return MatchDetail(summary(match, userId, names), match.seed!!, listOf(names[match.hostId], names[match.guestId]), json.readTree(match.moves!!), match.createdAt!!)
    }

    /** Takes the open seat of [matchId], opened by its link. */
    @Transactional
    fun join(userId: UUID, matchId: UUID): MatchDetail {
        userStore.requiredUser(userId)
        val match = lock(matchId)
        if (seatOf(match, userId) >= 0) return detail(userId, matchId)
        if (match.status != OPEN) throw ResponseStatusException(HttpStatus.CONFLICT, "Someone else took this seat.")
        dsl.update(CORRESPONDENCE_MATCHES)
            .set(CORRESPONDENCE_MATCHES.GUEST_ID, userId)
            .set(CORRESPONDENCE_MATCHES.STATUS, ACTIVE)
            .set(CORRESPONDENCE_MATCHES.UPDATED_AT, now())
            .where(CORRESPONDENCE_MATCHES.ID.eq(matchId))
            .execute()
        return detail(userId, matchId)
    }

    @Transactional
    fun move(userId: UUID, matchId: UUID, request: MoveRequest): MatchDetail {
        userStore.requiredUser(userId)
        val match = lock(matchId)
        val seat = seatOf(match, userId)
        if (seat < 0) throw notFound()
        // The host may make the first moves while the link waits to be opened.
        if (match.status != ACTIVE && !(match.status == OPEN && seat == 0)) throw ResponseStatusException(HttpStatus.CONFLICT, "This game is over.")
        if (request.ply != match.ply) throw ResponseStatusException(HttpStatus.CONFLICT, "The game has moved on; it is shown anew.")
        if (seat !in waitingList(match.waiting!!)) throw ResponseStatusException(HttpStatus.CONFLICT, "It is not your move.")
        require(match.ply!! < MAX_MOVES) { "This game has too many moves." }
        require(json.writeValueAsString(request.action).length <= MAX_ACTION) { "A move is at most 2000 characters." }
        require(request.winner == null || request.winner in 0..1) { "There is no such seat." }
        val waiting = if (request.over) "" else waitingOf(request.waiting)
        val moves = json.readTree(match.moves!!) as ArrayNode
        moves.addObject().put("seat", seat).put("at", System.currentTimeMillis()).set("action", request.action)
        dsl.update(CORRESPONDENCE_MATCHES)
            .set(CORRESPONDENCE_MATCHES.MOVES, json.writeValueAsString(moves))
            .set(CORRESPONDENCE_MATCHES.PLY, match.ply!! + 1)
            .set(CORRESPONDENCE_MATCHES.WAITING, waiting)
            .set(CORRESPONDENCE_MATCHES.STATUS, if (request.over) FINISHED else match.status)
            .set(CORRESPONDENCE_MATCHES.WINNER, if (request.over) request.winner?.toShort() else null)
            .set(CORRESPONDENCE_MATCHES.UPDATED_AT, now())
            .where(CORRESPONDENCE_MATCHES.ID.eq(matchId))
            .execute()
        notifications.forgetDuel(userId, matchId)
        val opponent = opponentOf(match, userId)
        if (opponent != null) {
            val me = name(userId)
            when {
                request.over -> notifications.matchResult(opponent, matchId, outcome(request.winner, 1 - seat), match.game!!, me)
                (1 - seat) in waitingList(waiting) -> notifications.matchTurn(opponent, matchId, match.game!!, me)
            }
        }
        return detail(userId, matchId)
    }

    /**
     * The reader gives up [matchId]: the other wins. An open game nobody took is thrown away; one
     * the reader was asked to by name and has not moved in yet is declined.
     */
    @Transactional
    fun resign(userId: UUID, matchId: UUID): MatchDetail? {
        userStore.requiredUser(userId)
        val match = lock(matchId)
        val seat = seatOf(match, userId)
        if (seat < 0) throw notFound()
        if (match.status != OPEN && match.status != ACTIVE) throw ResponseStatusException(HttpStatus.CONFLICT, "This game is over.")
        if (match.guestId == null) {
            dsl.deleteFrom(CORRESPONDENCE_MATCHES).where(CORRESPONDENCE_MATCHES.ID.eq(matchId)).execute()
            notifications.forgetDuel(userId, matchId)
            return null
        }
        val declined = seat == 1 && match.invited == true && json.readTree(match.moves!!).none { it.path("seat").asInt() == 1 }
        dsl.update(CORRESPONDENCE_MATCHES)
            .set(CORRESPONDENCE_MATCHES.STATUS, if (declined) DECLINED else FINISHED)
            .set(CORRESPONDENCE_MATCHES.WINNER, if (declined) null else (1 - seat).toShort())
            .set(CORRESPONDENCE_MATCHES.RESIGNED, seat.toShort())
            .set(CORRESPONDENCE_MATCHES.WAITING, "")
            .set(CORRESPONDENCE_MATCHES.UPDATED_AT, now())
            .where(CORRESPONDENCE_MATCHES.ID.eq(matchId))
            .execute()
        notifications.forgetDuel(userId, matchId)
        opponentOf(match, userId)?.let { notifications.matchResult(it, matchId, if (declined) "DECLINED" else "WON", match.game!!, name(userId)) }
        return detail(userId, matchId)
    }

    private fun summary(match: CorrespondenceMatchesRecord, userId: UUID, names: Map<UUID?, String>): MatchSummary {
        val seat = seatOf(match, userId)
        val waiting = waitingList(match.waiting!!)
        val running = match.status == ACTIVE || (match.status == OPEN && seat == 0)
        return MatchSummary(
            match.id!!, match.game!!, match.status!!, seat, opponentOf(match, userId)?.let { names[it] }, match.invited == true,
            running && seat in waiting, waiting, match.winner?.toInt(), match.resigned?.toInt(), match.ply!!, match.updatedAt!!,
        )
    }

    private fun outcome(winner: Int?, seat: Int) = when (winner) {
        null -> "DRAW"
        seat -> "WON"
        else -> "LOST"
    }

    private fun seatOf(match: CorrespondenceMatchesRecord, userId: UUID) = when (userId) {
        match.hostId -> 0
        match.guestId -> 1
        else -> -1
    }

    private fun opponentOf(match: CorrespondenceMatchesRecord, userId: UUID) = when (userId) {
        match.hostId -> match.guestId
        match.guestId -> match.hostId
        else -> null
    }

    private fun waitingOf(seats: List<Int>): String {
        val distinct = seats.distinct().sorted()
        require(distinct.all { it in 0..1 }) { "There is no such seat." }
        return distinct.joinToString(",")
    }

    private fun waitingList(waiting: String) = if (waiting.isEmpty()) emptyList() else waiting.split(",").map { it.toInt() }

    private fun names(ids: Collection<UUID?>): Map<UUID?, String> {
        val wanted = ids.filterNotNull().distinct()
        if (wanted.isEmpty()) return emptyMap()
        return dsl.select(USERS.ID, USERS.USERNAME).from(USERS).where(USERS.ID.`in`(wanted)).fetch().associate { it[USERS.ID] to it[USERS.USERNAME]!! }
    }

    private fun name(userId: UUID) = names(listOf(userId))[userId] ?: "?"

    private fun find(matchId: UUID) = dsl.selectFrom(CORRESPONDENCE_MATCHES).where(CORRESPONDENCE_MATCHES.ID.eq(matchId)).fetchOne() ?: throw notFound()

    private fun lock(matchId: UUID) = dsl.selectFrom(CORRESPONDENCE_MATCHES).where(CORRESPONDENCE_MATCHES.ID.eq(matchId)).forUpdate().fetchOne() ?: throw notFound()

    private fun notFound() = ResponseStatusException(HttpStatus.NOT_FOUND, "Game was not found.")

    private fun now() = OffsetDateTime.now(ZoneOffset.UTC)

    companion object {
        val GAMES = setOf("ttt", "four", "chess", "fleet", "checkers", "reversi", "mill", "backgammon")
        private val SEED = Regex("^[A-Za-z0-9]{4,40}$")
        const val OPEN = "OPEN"
        const val ACTIVE = "ACTIVE"
        const val FINISHED = "FINISHED"
        const val DECLINED = "DECLINED"
        const val MAX_RUNNING = 30
        const val MAX_MOVES = 3000
        const val MAX_ACTION = 2000
        const val ENDED_LISTED = 20L
        const val OPPONENTS_LISTED = 10
    }
}

@RestController
@RequestMapping("/api/matches")
class CorrespondenceController(private val matches: Correspondence) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt) = matches.list(jwt.userId())

    @PostMapping
    fun start(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: StartMatchRequest) = matches.start(jwt.userId(), request)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = matches.detail(jwt.userId(), id)

    @PostMapping("/{id}/join")
    fun join(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = matches.join(jwt.userId(), id)

    @PostMapping("/{id}/moves")
    fun move(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: MoveRequest) = matches.move(jwt.userId(), id, request)

    /** Gives up; answers nothing when an open game nobody took was thrown away. */
    @PostMapping("/{id}/resign")
    fun resign(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = matches.resign(jwt.userId(), id)
}
