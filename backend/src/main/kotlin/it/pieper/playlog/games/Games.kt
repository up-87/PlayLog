package it.pieper.playlog.games

import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.PLAY_SESSIONS
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** How a game ended; the frontend's registry and the database list the same. */
enum class Outcome { WON, LOST, DONE, ABANDONED }

/** A game played, as a device sends it; the id is the device's, so a game sent twice is kept once. */
data class PlaySessionRequest(
    val id: UUID,
    val game: String,
    val level: String,
    val seed: String,
    /** The language of a game with words, e.g. en; none for the others. */
    val language: String? = null,
    val startedAt: OffsetDateTime,
    val endedAt: OffsetDateTime,
    val seconds: Int,
    val outcome: Outcome,
    val score: Int? = null,
    /** The variant it was played in, which keeps high scores of its own (e.g. items); none for the plain game. */
    val variant: String? = null,
)

data class PlaySession(
    val id: UUID,
    val game: String,
    val level: String,
    val seed: String,
    /** The language of a game with words, e.g. en; none for the others. */
    val language: String? = null,
    val startedAt: OffsetDateTime,
    val endedAt: OffsetDateTime,
    val seconds: Int,
    val outcome: Outcome,
    val score: Int?,
    val variant: String? = null,
)

/** A game's totals for one account: games played and won, the time, and the best score of games played for a score. */
data class GameStats(val game: String, val played: Int, val won: Int, val seconds: Long, val bestScore: Int?)

data class SessionsAccepted(val accepted: Int)

/** The games an account played: kept as the devices send them, read back as a log and as totals. */
@Service
class PlaySessions(private val dsl: DSLContext, private val mediaLog: MediaLogTime) {
    /**
     * Keeps [sessions] for [userId]; one known already, by its id, is left as it is. The new ones go
     * to MediaLog for their time. How many were new.
     */
    @Transactional
    fun record(userId: UUID, sessions: List<PlaySessionRequest>): Int {
        require(sessions.size <= MAX_BATCH) { "Send at most $MAX_BATCH games at a time." }
        sessions.forEach(::check)
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        val added = sessions.filter { session ->
            dsl.insertInto(PLAY_SESSIONS)
                .set(PLAY_SESSIONS.ID, session.id)
                .set(PLAY_SESSIONS.USER_ID, userId)
                .set(PLAY_SESSIONS.GAME, session.game)
                .set(PLAY_SESSIONS.DIFFICULTY, session.level)
                .set(PLAY_SESSIONS.SEED, session.seed)
                .set(PLAY_SESSIONS.LANGUAGE, session.language)
                .set(PLAY_SESSIONS.STARTED_AT, session.startedAt)
                .set(PLAY_SESSIONS.ENDED_AT, session.endedAt)
                .set(PLAY_SESSIONS.SECONDS, session.seconds)
                .set(PLAY_SESSIONS.OUTCOME, session.outcome)
                .set(PLAY_SESSIONS.SCORE, session.score)
                .set(PLAY_SESSIONS.VARIANT, session.variant)
                .set(PLAY_SESSIONS.CREATED_AT, now)
                .onConflict(PLAY_SESSIONS.ID).doNothing()
                .execute() == 1
        }
        mediaLog.send(userId, added)
        return added.size
    }

    @Transactional(readOnly = true)
    fun recent(userId: UUID, limit: Int): List<PlaySession> =
        dsl.selectFrom(PLAY_SESSIONS)
            .where(PLAY_SESSIONS.USER_ID.eq(userId))
            .orderBy(PLAY_SESSIONS.ENDED_AT.desc())
            .limit(limit.coerceIn(1, 200))
            .fetch { PlaySession(it.id, it.game, it.difficulty, it.seed, it.language, it.startedAt, it.endedAt, it.seconds, it.outcome, it.score, it.variant) }

    /** The totals of each game the account played, the most played first. */
    @Transactional(readOnly = true)
    fun stats(userId: UUID): List<GameStats> {
        val played = DSL.count()
        val won = DSL.count().filterWhere(PLAY_SESSIONS.OUTCOME.eq(Outcome.WON))
        val seconds = DSL.sum(PLAY_SESSIONS.SECONDS)
        val best = DSL.max(PLAY_SESSIONS.SCORE).filterWhere(PLAY_SESSIONS.OUTCOME.eq(Outcome.DONE))
        return dsl.select(PLAY_SESSIONS.GAME, played, won, seconds, best)
            .from(PLAY_SESSIONS)
            .where(PLAY_SESSIONS.USER_ID.eq(userId))
            .groupBy(PLAY_SESSIONS.GAME)
            .orderBy(seconds.desc(), PLAY_SESSIONS.GAME)
            .fetch { GameStats(it.value1()!!, it.value2(), it.value3(), it.value4()?.toLong() ?: 0, it.value5()) }
    }

    private fun check(session: PlaySessionRequest) {
        require(GAME.matches(session.game)) { "A game is named by its id." }
        require(session.level in LEVELS) { "A level is easy, medium or hard." }
        require(SEED.matches(session.seed)) { "A seed has 4 to 16 letters and digits." }
        require(session.language == null || LANGUAGE.matches(session.language)) { "A language is named by its code." }
        require(session.variant == null || VARIANT.matches(session.variant)) { "A variant is named by a short word." }
        require(session.seconds in 0..MAX_SECONDS) { "A game lasts at most a day." }
        require(!session.endedAt.isBefore(session.startedAt)) { "A game ends after it starts." }
        require(session.endedAt.isBefore(OffsetDateTime.now().plusMinutes(5))) { "A game cannot end in the future." }
    }

    companion object {
        const val MAX_BATCH = 100
        const val MAX_SECONDS = 86_400
        val LEVELS = setOf("easy", "medium", "hard")
        private val GAME = Regex("^[a-z0-9-]{1,32}$")
        private val SEED = Regex("^[A-Z0-9]{4,16}$")
        private val LANGUAGE = Regex("^[a-z]{2,3}$")
        val VARIANT = Regex("^[a-z][a-zA-Z0-9]{0,31}$")
    }
}

@RestController
@RequestMapping("/api/games")
class GamesController(private val sessions: PlaySessions) {
    /** Keeps the games a device played; those it sent before are kept once. */
    @PostMapping("/sessions")
    fun record(@AuthenticationPrincipal jwt: Jwt, @RequestBody body: List<PlaySessionRequest>) =
        SessionsAccepted(sessions.record(jwt.userId(), body))

    @GetMapping("/sessions")
    fun recent(@AuthenticationPrincipal jwt: Jwt, @RequestParam(defaultValue = "50") limit: Int) = sessions.recent(jwt.userId(), limit)

    @GetMapping("/stats")
    fun stats(@AuthenticationPrincipal jwt: Jwt) = sessions.stats(jwt.userId())
}
