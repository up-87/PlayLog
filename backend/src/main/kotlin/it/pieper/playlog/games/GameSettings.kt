package it.pieper.playlog.games

import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.GAME_SETTINGS
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** One of the settings a browser keeps for PlayLog's games: [value] null when it was taken away. */
data class GameSetting(val key: String, val value: String?, val changedAt: OffsetDateTime)

data class GameSettingsList(val entries: List<GameSetting>)

/**
 * The settings PlayLog keeps in the browser for its games, kept for a signed-in player too, so they
 * follow to every device. Each setting keeps when it was last changed on a device, and the later
 * change wins, a removal as well. Only PlayLog's own keys, of a bounded size and number: it is no
 * store for anything else.
 */
@Service
class GameSettings(private val dsl: DSLContext, private val userStore: UserStore) {
    @Transactional(readOnly = true)
    fun list(userId: UUID): GameSettingsList {
        userStore.requiredUser(userId)
        return GameSettingsList(
            dsl.selectFrom(GAME_SETTINGS).where(GAME_SETTINGS.USER_ID.eq(userId)).orderBy(GAME_SETTINGS.SETTING_KEY).fetch {
                GameSetting(it.settingKey!!, it.settingValue, it.changedAt!!)
            },
        )
    }

    /** Takes [entries] where they are newer than what is kept; answers with all the player's settings after. */
    @Transactional
    fun merge(userId: UUID, entries: List<GameSetting>): GameSettingsList {
        userStore.requiredUser(userId)
        require(entries.size <= MAX_PER_REQUEST) { "At most 200 settings at once." }
        for (entry in entries) {
            require(KEY.matches(entry.key)) { "A setting's key is playlog. and up to 112 letters, digits, dots, dashes or underscores." }
            require(entry.value == null || entry.value.length <= MAX_VALUE) { "A setting is at most 8000 characters." }
        }
        val kept = dsl.selectCount().from(GAME_SETTINGS).where(GAME_SETTINGS.USER_ID.eq(userId)).fetchSingle().value1()
        val known = dsl.select(GAME_SETTINGS.SETTING_KEY).from(GAME_SETTINGS)
            .where(GAME_SETTINGS.USER_ID.eq(userId), GAME_SETTINGS.SETTING_KEY.`in`(entries.map { it.key }))
            .fetchSet(GAME_SETTINGS.SETTING_KEY)
        require(kept + entries.map { it.key }.distinct().count { it !in known } <= MAX_PER_USER) { "At most 400 settings are kept." }
        // A clock ahead on a device does not make its changes win for ever.
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        for (entry in entries.sortedBy { it.changedAt }) {
            val at = minOf(entry.changedAt, now)
            dsl.insertInto(GAME_SETTINGS)
                .set(GAME_SETTINGS.USER_ID, userId)
                .set(GAME_SETTINGS.SETTING_KEY, entry.key)
                .set(GAME_SETTINGS.SETTING_VALUE, entry.value)
                .set(GAME_SETTINGS.CHANGED_AT, at)
                .onConflict(GAME_SETTINGS.USER_ID, GAME_SETTINGS.SETTING_KEY)
                .doUpdate()
                .set(GAME_SETTINGS.SETTING_VALUE, DSL.excluded(GAME_SETTINGS.SETTING_VALUE))
                .set(GAME_SETTINGS.CHANGED_AT, DSL.excluded(GAME_SETTINGS.CHANGED_AT))
                // The later change wins: an older one from a device that was away changes nothing.
                .where(GAME_SETTINGS.CHANGED_AT.lt(DSL.excluded(GAME_SETTINGS.CHANGED_AT)))
                .execute()
        }
        return list(userId)
    }

    // The messages name the limits as written, so that they can be translated as they are.
    companion object {
        private val KEY = Regex("^playlog\\.[A-Za-z0-9._-]{1,112}$")
        const val MAX_VALUE = 8000
        const val MAX_PER_REQUEST = 200
        const val MAX_PER_USER = 400
    }
}

@RestController
class GameSettingsController(private val settings: GameSettings) {
    @GetMapping("/api/games/settings")
    fun list(@AuthenticationPrincipal jwt: Jwt) = settings.list(jwt.userId())

    @PutMapping("/api/games/settings")
    fun merge(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: GameSettingsList) = settings.merge(jwt.userId(), request.entries)
}
