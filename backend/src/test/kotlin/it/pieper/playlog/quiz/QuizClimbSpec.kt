package it.pieper.playlog.quiz

import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import io.kotest.matchers.shouldBe
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.jooq.tables.references.QUIZ_QUESTIONS
import org.jooq.DSLContext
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
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class QuizClimbSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore
    @Autowired private lateinit var json: ObjectMapper
    @Autowired private lateinit var dsl: DSLContext

    private fun account(name: String) = userStore.create(name, "$name@example.test", "correct horse battery staple").id
    private fun MockHttpServletRequestBuilder.signedIn(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())
    private fun JsonNode.list(): List<JsonNode> = (0 until size()).map { get(it) }

    private fun call(request: MockHttpServletRequestBuilder, body: Any? = null, expect: Int = 200): JsonNode {
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
        val response = mockMvc.perform(request).andExpect(status().`is`(expect)).andReturn().response.contentAsString
        return if (response.isBlank()) json.nullNode() else json.readTree(response)
    }

    /** Chooses the first category offered and answers its question, rightly when [right]. */
    private fun MockHttpServletRequestBuilder.by(userId: UUID?) = if (userId == null) this else signedIn(userId)

    private fun step(user: UUID?, run: JsonNode, right: Boolean): JsonNode {
        val id = run["id"].asString()
        val shown = call(post("/public/quiz/climb/$id/category").by(user), mapOf("categoryId" to run["offered"][0]["id"].asString()))
        val question = shown["question"]
        val answers = question["answers"].list().map { it.asString() }
        val correct = dsl.select(QUIZ_QUESTIONS.CORRECT).from(QUIZ_QUESTIONS)
            .where(QUIZ_QUESTIONS.QUESTION.eq(question["question"].asString()), QUIZ_QUESTIONS.CORRECT.`in`(answers)).limit(1).fetchSingle(QUIZ_QUESTIONS.CORRECT)
        val choice = if (right) answers.indexOf(correct) else answers.indexOfFirst { it != correct }
        return call(post("/public/quiz/climb/$id/answer").by(user), mapOf("step" to question["slot"].asInt(), "choice" to choice))
    }

    init {
        test("a run climbs while the answers are right and ends at the first wrong one; the best runs are listed") {
            val tag = UUID.randomUUID().toString().take(6)
            val player = account("cl$tag")
            call(get("/public/quiz/climb/current").by(player), expect = 204)
            var run = call(post("/public/quiz/climb").by(player), mapOf("language" to "en"))
            run["offered"].size() shouldBe 2
            run["score"].asInt() shouldBe 0
            val asked = mutableSetOf<String>()
            repeat(3) {
                val reveal = step(player, run, right = true)
                reveal["right"].asBoolean() shouldBe true
                run = reveal["run"]
                run["over"].asBoolean() shouldBe false
            }
            run["score"].asInt() shouldBe 3
            call(get("/public/quiz/climb/current").by(player))["id"].asString() shouldBe run["id"].asString()
            // A question shown and reloaded stays the same.
            val shown = call(post("/public/quiz/climb/${run["id"].asString()}/category").by(player), mapOf("categoryId" to run["offered"][0]["id"].asString()))
            call(get("/public/quiz/climb/${run["id"].asString()}").by(player))["question"]["question"].asString() shouldBe shown["question"]["question"].asString()
            asked += shown["question"]["question"].asString()
            val end = call(post("/public/quiz/climb/${run["id"].asString()}/answer").by(player), mapOf("step" to 3, "choice" to null))
            end["right"].asBoolean() shouldBe false
            end["run"]["over"].asBoolean() shouldBe true
            end["run"]["score"].asInt() shouldBe 3
            call(post("/public/quiz/climb/${run["id"].asString()}/answer").by(player), mapOf("step" to 3, "choice" to 0), expect = 409)

            val best = call(get("/public/quiz/climb/best?language=en").by(player))
            best["mine"]["score"].asInt() shouldBe 3
            best["top"].list().any { it["username"].asString() == "cl$tag" } shouldBe true
            // Others cannot see a run.
            call(get("/public/quiz/climb/${run["id"].asString()}").by(account("cm$tag")), expect = 404)
            // The next run knows the best so far.
            call(post("/public/quiz/climb").by(player), mapOf("language" to "en"))["best"].asInt() shouldBe 3
        }

        test("a visitor climbs without an account; the run is theirs by its id and never among the best") {
            call(get("/public/quiz/languages")).list().map { it.asString() }.contains("en") shouldBe true
            var run = call(post("/public/quiz/climb"), mapOf("language" to "en"))
            run["best"].asInt() shouldBe 0
            repeat(2) { run = step(null, run, right = true)["run"] }
            val id = run["id"].asString()
            call(get("/public/quiz/climb/$id"))["score"].asInt() shouldBe 2
            // An account does not get at a visitor's run.
            call(get("/public/quiz/climb/$id").by(account("cv${UUID.randomUUID().toString().take(6)}")), expect = 404)
            val end = step(null, run, right = false)
            end["run"]["over"].asBoolean() shouldBe true
            call(get("/public/quiz/climb/current"), expect = 204)
            call(get("/public/quiz/climb/best?language=en"))["mine"].isNull shouldBe true
            // The duels stay for accounts.
            call(get("/api/quiz/me"), expect = 401)
        }
    }
}
