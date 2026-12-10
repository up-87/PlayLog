package it.pieper.playlog.games

import it.pieper.loglib.federation.PeerOutbox
import it.pieper.loglib.peer.PeerEventType
import it.pieper.loglib.peer.PeerPlaySession
import it.pieper.playlog.jooq.tables.references.USERS
import it.pieper.playlog.peer.FederationProperties
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import tools.jackson.databind.ObjectMapper
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Sends the games an account played to MediaLog, where their time shows as everyday media of its own
 * with the games as the note (see "Play time" in the README). Only with MediaLog a member; each game
 * once, when it is first kept here, named in the account's language.
 */
@Service
class MediaLogTime(
    private val dsl: DSLContext,
    private val federation: FederationProperties,
    private val outbox: PeerOutbox,
    private val json: ObjectMapper,
) {
    private val names = ConcurrentHashMap<String, Map<String, String>>()

    /** Queues [sessions], new games of [userId], for MediaLog; games with no time played are left out. */
    fun send(userId: UUID, sessions: List<PlaySessionRequest>) {
        if (federation.member(MEDIALOG) == null) return
        val played = sessions.filter { it.seconds > 0 }
        if (played.isEmpty()) return
        val language = dsl.select(USERS.LANGUAGE).from(USERS).where(USERS.ID.eq(userId)).fetchOne(USERS.LANGUAGE) ?: DEFAULT_LANGUAGE
        played.forEach { session ->
            val data = PeerPlaySession(
                id = session.id,
                game = session.game,
                gameName = nameOf(session.game, language),
                level = session.level,
                endedAt = session.endedAt.toInstant(),
                seconds = session.seconds,
                outcome = session.outcome.name,
                score = session.score,
            )
            outbox.enqueue(MEDIALOG, PeerEventType.PLAY_SESSION, userId, data)
        }
    }

    /** The game's name in [language], else in English, else its id, from the texts the frontend shows too. */
    fun nameOf(game: String, language: String): String =
        namesIn(language)[game] ?: namesIn(DEFAULT_LANGUAGE)[game] ?: game

    private fun namesIn(language: String): Map<String, String> = names.computeIfAbsent(language) {
        val texts = javaClass.getResourceAsStream("/i18n/games.$language.json") ?: return@computeIfAbsent emptyMap()
        val root = texts.use { json.readTree(it) }
        root.properties().mapNotNull { (id, game) -> game.path("name").takeIf { it.isString }?.let { id to it.asString() } }.toMap()
    }

    private companion object {
        const val MEDIALOG = "MediaLog"
        const val DEFAULT_LANGUAGE = "en"
    }
}
