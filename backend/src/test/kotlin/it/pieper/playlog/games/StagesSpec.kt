package it.pieper.playlog.games

import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.persistence.Role
import it.pieper.playlog.auth.persistence.UserRepository
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class StagesSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore
    @Autowired private lateinit var users: UserRepository

    private val mapper = JsonMapper()
    private fun account() = UUID.randomUUID().toString().take(8).let { userStore.create("s$it", "s$it@example.test", "correct horse battery staple").id }
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())
    private fun MockHttpServletRequestBuilder.json(body: String) = contentType(MediaType.APPLICATION_JSON).content(body)
    private fun code() = "X" + UUID.randomUUID().toString().replace("-", "").uppercase().filter { it in "ABCDEFGHJKMNPQRSTUVWXYZ23456789" }.take(15)

    private fun save(userId: UUID, code: String, title: String = "Gridlock", game: String = "jam") =
        mockMvc.perform(post("/api/games/$game/stages").by(userId).json("""{"code":"$code","title":"$title"}"""))

    private fun stageId(userId: UUID, code: String): String =
        mapper.readTree(save(userId, code).andReturn().response.contentAsString)["stage"]["id"].asString()

    init {
        test("a stage is saved once per code, rated by others, and listed by its rating") {
            val author = account()
            val fan = account()
            val critic = account()
            val code = code()
            save(author, code, "  Rush   hour ").andExpect(status().isOk)
                .andExpect(jsonPath("$.created").value(true))
                .andExpect(jsonPath("$.stage.title").value("Rush hour"))
                .andExpect(jsonPath("$.stage.mine").value(true))
            // Someone else saving the same board finds it under its first title.
            save(fan, code, "Mine now").andExpect(jsonPath("$.created").value(false)).andExpect(jsonPath("$.stage.title").value("Rush hour"))
            val id = stageId(author, code)

            mockMvc.perform(put("/api/games/stages/$id/vote").by(author).json("""{"vote":"UP"}""")).andExpect(status().isForbidden)
            mockMvc.perform(put("/api/games/stages/$id/vote").by(fan).json("""{"vote":"UP"}""")).andExpect(jsonPath("$.up").value(1)).andExpect(jsonPath("$.vote").value("UP"))
            mockMvc.perform(put("/api/games/stages/$id/vote").by(critic).json("""{"vote":"DOWN"}""")).andExpect(jsonPath("$.down").value(1))
            mockMvc.perform(put("/api/games/stages/$id/vote").by(critic).json("""{"vote":"UP"}""")).andExpect(jsonPath("$.up").value(2)).andExpect(jsonPath("$.down").value(0))
            mockMvc.perform(put("/api/games/stages/$id/vote").by(critic).json("""{"vote":null}""")).andExpect(jsonPath("$.up").value(1)).andExpect(jsonPath("$.vote").isEmpty)

            val other = stageId(fan, code())
            mockMvc.perform(get("/api/games/jam/stages?list=TOP&size=50").by(critic)).andExpect(status().isOk)
                .andExpect(jsonPath("$.items[?(@.id == '$id')].up").value(1))
            mockMvc.perform(get("/api/games/jam/stages?list=MINE").by(fan))
                .andExpect(jsonPath("$.items.length()").value(1)).andExpect(jsonPath("$.items[0].id").value(other))
        }

        test("a code that is no code, or a game without an editor, is refused") {
            val user = account()
            save(user, "not a code").andExpect(status().isBadRequest)
            save(user, code(), game = "sudoku").andExpect(status().isBadRequest)
            save(user, code(), title = " ").andExpect(status().isBadRequest)
        }

        test("the team curates stages, and a report can take one away for good") {
            val admin = users.findByUsernameIgnoreCase("admin")!!.id
            val author = account()
            val reporter = account()
            val moderator = account()
            userStore.changeRole(admin, moderator, Role.MODERATOR)
            val code = code()
            val id = stageId(author, code)

            mockMvc.perform(put("/api/admin/stages/$id/curated").by(reporter).json("""{"curated":true}""")).andExpect(status().isForbidden)
            mockMvc.perform(put("/api/admin/stages/$id/curated").by(moderator).json("""{"curated":true}""")).andExpect(jsonPath("$.curated").value(true))
            mockMvc.perform(get("/api/games/jam/stages?list=CURATED&size=50").by(reporter)).andExpect(jsonPath("$.items[?(@.id == '$id')]").isNotEmpty)

            mockMvc.perform(post("/api/games/stages/$id/reports").by(author).json("""{"note":"mine"}""")).andExpect(status().isForbidden)
            mockMvc.perform(post("/api/games/stages/$id/reports").by(reporter).json("""{"note":" "}""")).andExpect(status().isBadRequest)
            mockMvc.perform(post("/api/games/stages/$id/reports").by(reporter).json("""{"note":"A rude title"}""")).andExpect(status().isNoContent)
            mockMvc.perform(post("/api/games/stages/$id/reports").by(reporter).json("""{"note":"Still rude"}""")).andExpect(status().isNoContent)

            mockMvc.perform(get("/api/admin/stage-reports?status=OPEN&size=100").by(reporter)).andExpect(status().isForbidden)
            val reports = mapper.readTree(mockMvc.perform(get("/api/admin/stage-reports?status=OPEN&size=100").by(moderator)).andReturn().response.contentAsString)["items"]
            val mine = reports.filter { it["stage"]["id"].asString() == id }
            check(mine.size == 1) { "one open report, not ${mine.size}" }
            mockMvc.perform(post("/api/admin/stage-reports/${mine[0]["id"].asString()}").by(moderator).json("""{"status":"RESOLVED","remove":true}""")).andExpect(status().isNoContent)

            mockMvc.perform(get("/api/games/jam/stages?list=CURATED&size=50").by(reporter)).andExpect(jsonPath("$.items[?(@.id == '$id')]").isEmpty)
            mockMvc.perform(put("/api/games/stages/$id/vote").by(reporter).json("""{"vote":"UP"}""")).andExpect(status().isNotFound)
            save(reporter, code).andExpect(status().isConflict)
        }

        test("an author takes a stage away, nobody else") {
            val author = account()
            val other = account()
            val id = stageId(author, code())
            mockMvc.perform(delete("/api/games/stages/$id").by(other)).andExpect(status().isForbidden)
            mockMvc.perform(delete("/api/games/stages/$id").by(author)).andExpect(status().isNoContent)
            mockMvc.perform(get("/api/games/jam/stages?list=MINE").by(author)).andExpect(jsonPath("$.items.length()").value(0))
        }
    }
}
