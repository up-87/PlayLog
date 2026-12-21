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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class HighScoresSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore

    private fun account(name: String) = userStore.create(name, "$name@example.test", "correct horse battery staple").id
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())

    private fun play(userId: UUID, score: Int, seed: String = "K7F3Q2", level: String = "easy", minute: Int = 5) =
        mockMvc.perform(
            post("/api/games/sessions").by(userId).contentType(MediaType.APPLICATION_JSON).content(
                """[{"id":"${UUID.randomUUID()}","game":"breaker","level":"$level","seed":"$seed","startedAt":"2026-12-09T10:00:00Z","endedAt":"2026-12-09T10:${"%02d".format(minute)}:00Z","seconds":60,"outcome":"LOST","score":$score}]""",
            ),
        ).andExpect(status().isOk)

    init {
        test("each account's best counts once; an editor's board does not count; who hides is not named but sees their place") {
            val tag = UUID.randomUUID().toString().take(6)
            val first = account("hi1$tag")
            val second = account("hi2$tag")
            val shy = account("hi3$tag")
            // Medium, so that no other test's scores mix in.
            play(first, 900, level = "medium")
            play(first, 400, level = "medium")
            play(second, 900, level = "medium", minute = 7)
            play(second, 99_999, seed = "XABCDEFGHJKMNP", level = "medium")
            play(shy, 5000, level = "medium")
            mockMvc.perform(put("/api/games/score-sharing").by(shy).contentType(MediaType.APPLICATION_JSON).content("""{"scoresPublic":false}"""))
                .andExpect(jsonPath("$.scoresPublic").value(false))

            mockMvc.perform(get("/api/games/breaker/high-scores?level=medium").by(second)).andExpect(status().isOk)
                .andExpect(jsonPath("$.top.length()").value(2))
                .andExpect(jsonPath("$.top[0].username").value("hi1$tag"))
                .andExpect(jsonPath("$.top[0].score").value(900))
                .andExpect(jsonPath("$.top[1].username").value("hi2$tag"))
                .andExpect(jsonPath("$.top[1].mine").value(true))
                .andExpect(jsonPath("$.mine.rank").value(2))
            mockMvc.perform(get("/api/games/breaker/high-scores?level=medium").by(shy))
                .andExpect(jsonPath("$.mine.rank").value(1))
                .andExpect(jsonPath("$.mine.score").value(5000))
            mockMvc.perform(get("/api/games/sudoku/high-scores?level=medium").by(shy)).andExpect(status().isBadRequest)
        }

        test("a board keeps a table of the codes that begin with it") {
            val tag = UUID.randomUUID().toString().take(6)
            val night = account("hb1$tag")
            val noon = account("hb2$tag")
            play(night, 300, seed = "QNAB3X", level = "hard")
            play(noon, 800, seed = "QDAB3X", level = "hard")
            mockMvc.perform(get("/api/games/breaker/high-scores?level=hard&board=QN").by(night)).andExpect(status().isOk)
                .andExpect(jsonPath("$.board").value("QN"))
                .andExpect(jsonPath("$.top.length()").value(1))
                .andExpect(jsonPath("$.top[0].score").value(300))
            mockMvc.perform(get("/api/games/breaker/high-scores?level=hard&board=QD").by(night))
                .andExpect(jsonPath("$.top[0].score").value(800))
                .andExpect(jsonPath("$.mine").doesNotExist())
            mockMvc.perform(get("/api/games/breaker/high-scores?level=hard&board=q%25").by(night)).andExpect(status().isBadRequest)
        }
    }
}
