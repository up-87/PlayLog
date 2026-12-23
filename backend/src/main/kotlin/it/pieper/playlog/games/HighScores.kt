package it.pieper.playlog.games

import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.PLAY_SESSIONS
import it.pieper.playlog.jooq.tables.references.USERS
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.OffsetDateTime
import java.util.UUID

data class HighScore(val rank: Int, val username: String, val score: Int, val at: OffsetDateTime, val mine: Boolean)

/** A game's best: the top of those who show their scores, and the reader's own place, shown or not. */
data class HighScoreTable(val game: String, val level: String, val top: List<HighScore>, val mine: HighScore?, val board: String? = null, val variant: String? = null)

data class ScoreSharing(val scoresPublic: Boolean)

/**
 * The high scores of the games played for points: each account's best of a game and level, from
 * the games it logged. Boards from an editor do not count, as anyone can build an easy one. A game
 * whose seed begins with what was chosen for it (Fowl Play's place and time) keeps a table for each
 * choice: [board] is that beginning.
 */
@Service
class HighScores(private val dsl: DSLContext, private val userStore: UserStore) {
    @Transactional(readOnly = true)
    fun table(userId: UUID, game: String, level: String, limit: Int, board: String? = null, variant: String? = null): HighScoreTable {
        require(game in SCORED_GAMES) { "This game has no high scores." }
        require(board == null || BOARD.matches(board)) { "A board is the first few characters of a code." }
        require(variant == null || PlaySessions.VARIANT.matches(variant)) { "A variant is named by a short word." }
        require(level in PlaySessions.LEVELS) { "A level is easy, medium or hard." }
        val best = DSL.max(PLAY_SESSIONS.SCORE).`as`("best")
        val reached = DSL.min(PLAY_SESSIONS.ENDED_AT).`as`("reached")
        // Each account's best, and when it first got there.
        val bests = dsl.select(PLAY_SESSIONS.USER_ID, best)
            .from(PLAY_SESSIONS)
            .where(counted(game, level, board, variant))
            .groupBy(PLAY_SESSIONS.USER_ID)
            .asTable("bests")
        val bestUser = bests.field(PLAY_SESSIONS.USER_ID)!!
        val bestScore = bests.field(best)!!
        val firstAt = dsl.select(reached).from(PLAY_SESSIONS)
            .where(counted(game, level, board, variant), PLAY_SESSIONS.USER_ID.eq(bestUser), PLAY_SESSIONS.SCORE.eq(bestScore))
            .asField<OffsetDateTime>("first_at")
        val rows = dsl.select(bestUser, bestScore, firstAt, USERS.USERNAME, USERS.SCORES_PUBLIC)
            .from(bests).join(USERS).on(USERS.ID.eq(bestUser))
            .orderBy(bestScore.desc(), firstAt.asc(), USERS.USERNAME)
            .fetch()
        val shown = rows.filter { it[USERS.SCORES_PUBLIC] == true }
        val top = shown.take(limit.coerceIn(1, 50)).mapIndexed { index, row ->
            HighScore(index + 1, row[USERS.USERNAME]!!, row[bestScore]!!, row[firstAt]!!, row[bestUser] == userId)
        }
        // The reader's place counts those shown ahead, and the reader.
        val own = rows.firstOrNull { it[bestUser] == userId }?.let { row ->
            val ahead = shown.count { it[bestUser] != userId && (it[bestScore]!! > row[bestScore]!! || (it[bestScore] == row[bestScore] && it[firstAt]!! < row[firstAt]!!)) }
            HighScore(ahead + 1, row[USERS.USERNAME]!!, row[bestScore]!!, row[firstAt]!!, true)
        }
        return HighScoreTable(game, level, top, own, board, variant)
    }

    @Transactional(readOnly = true)
    fun sharing(userId: UUID) = ScoreSharing(
        dsl.select(USERS.SCORES_PUBLIC).from(USERS).where(USERS.ID.eq(userStore.requiredUser(userId).id)).fetchSingle(USERS.SCORES_PUBLIC)!!,
    )

    @Transactional
    fun share(userId: UUID, shown: Boolean): ScoreSharing {
        userStore.requiredUser(userId)
        dsl.update(USERS).set(USERS.SCORES_PUBLIC, shown).where(USERS.ID.eq(userId)).execute()
        return ScoreSharing(shown)
    }

    /** The games of [game] at [level] that count: of [board]'s codes if given, and of [variant] only (none: the plain game). */
    private fun counted(game: String, level: String, board: String?, variant: String?) =
        PLAY_SESSIONS.GAME.eq(game)
            .and(PLAY_SESSIONS.DIFFICULTY.eq(level))
            .and(PLAY_SESSIONS.SCORE.isNotNull)
            .and(PLAY_SESSIONS.OUTCOME.`in`(Outcome.WON, Outcome.LOST, Outcome.DONE))
            // An editor's code: X and at least 13 more.
            .and(DSL.not(PLAY_SESSIONS.SEED.like("X%").and(DSL.length(PLAY_SESSIONS.SEED).ge(14))))
            .and(if (board == null) DSL.noCondition() else PLAY_SESSIONS.SEED.startsWith(board))
            .and(if (variant == null) PLAY_SESSIONS.VARIANT.isNull else PLAY_SESSIONS.VARIANT.eq(variant))

    companion object {
        /** The games played for points, more being better. */
        /** The beginning of a code that a table of its own is kept for. */
        private val BOARD = Regex("[A-Z2-9]{1,4}")

        val SCORED_GAMES = setOf("runner", "runner2", "bits", "rogue", "rogue-endless", "breaker", "swarm", "worm", "blocks", "crossing", "captcha", "stonks", "cat", "spam", "city", "defense", "pinball", "swap", "fowl", "vigil", "siege", "rush", "leap", "laps", "horizon", "bumble", "lance", "teacup", "wing", "isle", "underline", "commute")
    }
}

@RestController
class HighScoresController(private val highScores: HighScores) {
    @GetMapping("/api/games/{game}/high-scores")
    fun table(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String, @RequestParam level: String, @RequestParam(defaultValue = "10") limit: Int, @RequestParam(required = false) board: String?, @RequestParam(required = false) variant: String?) =
        highScores.table(jwt.userId(), game, level, limit, board, variant)

    @GetMapping("/api/games/score-sharing")
    fun sharing(@AuthenticationPrincipal jwt: Jwt) = highScores.sharing(jwt.userId())

    @PutMapping("/api/games/score-sharing")
    fun share(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: ScoreSharing) = highScores.share(jwt.userId(), request.scoresPublic)
}
