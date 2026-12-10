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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GamesSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore

    private fun account() = UUID.randomUUID().toString().take(8).let { userStore.create("g$it", "g$it@example.test", "correct horse battery staple").id }
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())

    private fun session(
        id: UUID = UUID.randomUUID(),
        game: String = "sudoku",
        seconds: Int = 300,
        outcome: String = "WON",
        score: Int? = null,
        endedAt: String = "2026-12-09T10:05:00Z",
        seed: String = "K7F3Q2",
    ) = """{"id":"$id","game":"$game","level":"hard","seed":"$seed",${if (game == "words") "\"language\":\"de\"," else ""}"startedAt":"2026-12-09T10:00:00Z","endedAt":"$endedAt","seconds":$seconds,"outcome":"$outcome"${score?.let { ",\"score\":$it" } ?: ""}}"""

    private fun send(userId: UUID, vararg sessions: String) =
        mockMvc.perform(post("/api/games/sessions").by(userId).contentType(MediaType.APPLICATION_JSON).content(sessions.joinToString(",", "[", "]")))

    init {
        test("an account logs its games, each once however often a device sends it, and reads them back with their totals") {
            val user = account()
            val other = account()
            val first = UUID.randomUUID()
            send(user, session(first), session(game = "runner", seconds = 60, outcome = "DONE", score = 812, endedAt = "2026-12-09T11:00:00Z"))
                .andExpect(status().isOk).andExpect(jsonPath("$.accepted").value(2))
            // Sent again after the connection came back: nothing doubles.
            send(user, session(first), session(game = "runner", seconds = 90, outcome = "DONE", score = 455, endedAt = "2026-12-09T12:00:00Z"))
                .andExpect(jsonPath("$.accepted").value(1))
            send(other, session(game = "words", seconds = 30, outcome = "LOST"))
            mockMvc.perform(get("/api/games/sessions").by(other)).andExpect(jsonPath("$[0].language").value("de"))

            mockMvc.perform(get("/api/games/sessions").by(user)).andExpect(status().isOk)
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].game").value("runner"))
                .andExpect(jsonPath("$[0].score").value(455))
                .andExpect(jsonPath("$[2].id").value(first.toString()))
                .andExpect(jsonPath("$[2].seed").value("K7F3Q2"))

            mockMvc.perform(get("/api/games/stats").by(user)).andExpect(status().isOk)
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].game").value("sudoku"))
                .andExpect(jsonPath("$[0].played").value(1))
                .andExpect(jsonPath("$[0].won").value(1))
                .andExpect(jsonPath("$[0].seconds").value(300))
                .andExpect(jsonPath("$[1].game").value("runner"))
                .andExpect(jsonPath("$[1].seconds").value(150))
                .andExpect(jsonPath("$[1].bestScore").value(812))
        }

        test("a game that is no game is refused, and nothing of its batch is kept") {
            val user = account()
            send(user, session(), session(seed = "not a seed")).andExpect(status().isBadRequest)
            send(user, session(seconds = 90_000)).andExpect(status().isBadRequest)
            send(user, session(endedAt = "2026-12-09T09:00:00Z")).andExpect(status().isBadRequest)
            send(user, session(outcome = "PAUSED")).andExpect(status().isBadRequest)
            mockMvc.perform(get("/api/games/sessions").by(user)).andExpect(jsonPath("$.length()").value(0))
        }

        test("the administrator keeps no games") {
            send(UUID.fromString("00000000-0000-0000-0000-000000000001"), session()).andExpect(status().isForbidden)
        }
    }
}
