package it.pieper.playlog.games

import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import it.pieper.playlog.auth.application.UserStore
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GameSettingsSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore

    private fun account(name: String) = userStore.create(name, "$name@example.test", "correct horse battery staple").id
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())

    private fun send(userId: UUID, entries: String) =
        mockMvc.perform(put("/api/games/settings").by(userId).contentType(MediaType.APPLICATION_JSON).content("""{"entries":[$entries]}"""))

    private fun entry(key: String, value: String?, at: String) =
        """{"key":"$key","value":${value?.let { "\"$it\"" } ?: "null"},"changedAt":"$at"}"""

    init {
        test("keeps each player's settings, the later change winning, a removal too; nobody sees another's") {
            val tag = UUID.randomUUID().toString().take(6)
            val player = account("gs1$tag")
            val other = account("gs2$tag")
            send(player, entry("playlog.cards.stack.colormatch", "off", "2026-12-20T10:00:00Z") + "," + entry("playlog.cards.seatNotes", "on", "2026-12-20T10:00:00Z"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.entries.length()").value(2))
            // An older change from a device that was away changes nothing; a newer one wins.
            send(player, entry("playlog.cards.stack.colormatch", "on", "2026-12-20T09:00:00Z") + "," + entry("playlog.cards.seatNotes", "off", "2026-12-20T11:00:00Z"))
                .andExpect(jsonPath("$.entries[0].key").value("playlog.cards.seatNotes"))
                .andExpect(jsonPath("$.entries[0].value").value("off"))
                .andExpect(jsonPath("$.entries[1].value").value("off"))
            // Taken away later: kept as removed, so it wins over the older value on other devices.
            send(player, entry("playlog.cards.seatNotes", null, "2026-12-20T12:00:00Z"))
                .andExpect(jsonPath("$.entries[0].value").doesNotExist())
            mockMvc.perform(get("/api/games/settings").by(player)).andExpect(status().isOk)
                .andExpect(jsonPath("$.entries.length()").value(2))
            mockMvc.perform(get("/api/games/settings").by(other)).andExpect(status().isOk)
                .andExpect(jsonPath("$.entries.length()").value(0))
        }

        test("takes only PlayLog's own keys of a bounded size") {
            val player = account("gs3${UUID.randomUUID().toString().take(6)}")
            send(player, entry("other.key", "x", "2026-12-20T10:00:00Z")).andExpect(status().isBadRequest)
            send(player, entry("playlog.cards.x", "y".repeat(8001), "2026-12-20T10:00:00Z")).andExpect(status().isBadRequest)
            mockMvc.perform(get("/api/games/settings").by(player)).andExpect(jsonPath("$.entries.length()").value(0))
        }

        test("needs a signed-in player") {
            mockMvc.perform(get("/api/games/settings")).andExpect(status().isUnauthorized)
        }
    }
}
