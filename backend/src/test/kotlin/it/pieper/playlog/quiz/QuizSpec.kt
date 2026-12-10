package it.pieper.playlog.quiz

import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import io.kotest.matchers.collections.shouldNotContain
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
class QuizSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore
    @Autowired private lateinit var json: ObjectMapper
    @Autowired private lateinit var dsl: DSLContext

    private fun account(name: String) = userStore.create(name, "$name@example.test", "correct horse battery staple").id
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())

    private fun call(request: MockHttpServletRequestBuilder, body: Any? = null, expect: Int = 200): JsonNode {
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
        val response = mockMvc.perform(request).andExpect(status().`is`(expect)).andReturn().response.contentAsString
        return if (response.isBlank()) json.nullNode() else json.readTree(response)
    }

    private fun JsonNode.list(): List<JsonNode> = (0 until size()).map { get(it) }

    private fun duel(user: UUID, id: String) = call(get("/api/quiz/duels/$id").by(user))

    private fun answer(user: UUID, id: String, leg: Int, slot: Int, choice: Int?, expect: Int = 200) =
        call(post("/api/quiz/duels/$id/answer").by(user), mapOf("leg" to leg, "slot" to slot, "choice" to choice), expect)

    /** Answers the questions left in the leg [user] plays now, all right or all wrong; returns the last reveal. */
    private fun playLeg(user: UUID, id: String, right: Boolean): JsonNode {
        var reveal: JsonNode = json.nullNode()
        while (duel(user, id)["action"].asString() == "PLAY") {
            val question = call(post("/api/quiz/duels/$id/question").by(user))
            val answers = question["answers"].list().map { it.asString() }
            answers.size shouldBe 4
            val correct = dsl.select(QUIZ_QUESTIONS.CORRECT).from(QUIZ_QUESTIONS)
                .where(QUIZ_QUESTIONS.QUESTION.eq(question["question"].asString()), QUIZ_QUESTIONS.CORRECT.`in`(answers)).limit(1).fetchSingle(QUIZ_QUESTIONS.CORRECT)
            val choice = if (right) answers.indexOf(correct) else answers.indexOfFirst { it != correct }
            reveal = answer(user, id, question["leg"].asInt(), question["slot"].asInt(), choice)
            reveal["right"].asBoolean() shouldBe right
            reveal["correct"].asInt() shouldBe answers.indexOf(correct)
            val legDone = reveal["slot"].asInt() == 4
            if (legDone) break
        }
        return reveal
    }

    init {
        test("a duel against a named player: legs in turn, answers shown to the second, ratings changed, history kept") {
            val tag = UUID.randomUUID().toString().take(6)
            val first = account("qa$tag")
            val second = account("qb$tag")
            call(get("/api/quiz/me").by(first))["languages"].list().map { it.asString() }.contains("en") shouldBe true

            var view = call(post("/api/quiz/duels").by(first), mapOf("opponent" to "qb$tag", "language" to "en"))
            val id = view["id"].asString()
            view["action"].asString() shouldBe "CHOOSE"
            view["offered"].size() shouldBe 4
            val firstCategory = view["offered"][0]["id"].asString()
            call(post("/api/quiz/duels/$id/category").by(first), mapOf("categoryId" to firstCategory))["action"].asString() shouldBe "PLAY"
            // The second waits until the first played.
            duel(second, id)["action"].asString() shouldBe "WAIT"
            call(post("/api/quiz/duels/$id/question").by(second), expect = 409)

            val question = call(post("/api/quiz/duels/$id/question").by(first))
            // Asking again shows the same question, its clock running on.
            call(post("/api/quiz/duels/$id/question").by(first))["question"].asString() shouldBe question["question"].asString()
            // Running out of time counts as wrong; a second answer is refused.
            answer(first, id, 1, 0, null)["right"].asBoolean() shouldBe false
            answer(first, id, 1, 0, 1, expect = 409)
            playLeg(first, id, right = false)
            duel(first, id)["action"].asString() shouldBe "WAIT"
            call(get("/api/notifications").by(second)).list().first { it["type"].asString() == "QUIZ_TURN" }["subject"].asString() shouldBe "$id qa$tag"

            view = duel(second, id)
            view["action"].asString() shouldBe "PLAY"
            view["legs"][0]["rows"].size() shouldBe 0
            val reveal = playLeg(second, id, right = true)
            reveal["opponent"]["right"].asBoolean() shouldBe false
            view = duel(second, id)
            view["action"].asString() shouldBe "CHOOSE"
            view["offered"].list().map { it["id"].asString() } shouldNotContain firstCategory
            view["legs"][0]["rows"].size() shouldBe 5
            view["legs"][0]["rows"][0]["theirs"]["right"].asBoolean() shouldBe false
            view["myScore"].asInt() shouldBe 5
            call(post("/api/quiz/duels/$id/category").by(second), mapOf("categoryId" to view["offered"][3]["id"].asString()))
            playLeg(second, id, right = true)
            duel(second, id)["action"].asString() shouldBe "WAIT"
            // The first does not see the second's answers of leg two before answering them.
            duel(first, id)["opponentScore"].asInt() shouldBe 5

            duel(first, id)["action"].asString() shouldBe "PLAY"
            playLeg(first, id, right = false)
            view = duel(first, id)
            view["action"].asString() shouldBe "FINISHED"
            view["outcome"].asString() shouldBe "LOST"
            view["opponentScore"].asInt() shouldBe 10
            view["legs"].size() shouldBe 2
            view["legs"][0]["chooser"].asString() shouldBe "qa$tag"
            view["legs"][0]["category"]["id"].asString() shouldBe firstCategory
            view["legs"][1]["chooser"].asString() shouldBe "qb$tag"
            view["legs"][1]["offered"].size() shouldBe 4
            view["legs"][1]["rows"].size() shouldBe 5
            val change = view["ratingChange"].asInt()
            change shouldBe -16
            duel(second, id)["ratingChange"].asInt() shouldBe 16
            call(get("/api/quiz/me").by(second))["rating"].asInt() shouldBe 1216
            call(get("/api/notifications").by(second)).list().first { it["type"].asString() == "QUIZ_RESULT" }["subject"].asString() shouldBe "$id WON qa$tag"
            call(get("/api/quiz/history").by(first))["items"].list().map { it["id"].asString() }.contains(id) shouldBe true
            call(get("/api/quiz/history").by(second))["items"].list().map { it["id"].asString() }.contains(id) shouldBe true
            call(get("/api/quiz/me").by(first))["opponents"].list().map { it.asString() } shouldBe listOf("qb$tag")
            // Others do not see it.
            call(get("/api/quiz/duels/$id").by(account("qc$tag")), expect = 404)
        }

        test("a stranger is matched to a duel that waits, and plays its first leg") {
            val tag = UUID.randomUUID().toString().take(6)
            val waiting = account("qs$tag")
            val stranger = account("qt$tag")
            var view = call(post("/api/quiz/duels").by(waiting), mapOf("language" to "de"))
            val id = view["id"].asString()
            view["opponent"].isNull shouldBe true
            call(post("/api/quiz/duels/$id/category").by(waiting), mapOf("categoryId" to view["offered"][0]["id"].asString()))
            playLeg(waiting, id, right = true)
            duel(waiting, id)["action"].asString() shouldBe "MATCHING"

            view = call(post("/api/quiz/duels").by(stranger), mapOf("language" to "de"))
            view["id"].asString() shouldBe id
            view["action"].asString() shouldBe "PLAY"
            view["opponent"].asString() shouldBe "qs$tag"
            call(post("/api/quiz/duels/$id/give-up").by(stranger))["outcome"].asString() shouldBe "LOST"
            duel(waiting, id)["outcome"].asString() shouldBe "WON"
            duel(waiting, id)["forfeited"].asBoolean() shouldBe true
        }

        test("a player's question waits for the team; four different answers are needed") {
            val tag = UUID.randomUUID().toString().take(6)
            val player = account("qq$tag")
            val category = call(get("/api/quiz/categories?language=en").by(player))[0]["id"].asString()
            val body = mapOf("categoryId" to category, "question" to "Which colour is the sky on a clear day?", "correct" to "Blue", "wrong" to listOf("Green", "Red", "Brown"))
            call(post("/api/quiz/questions").by(player), body)["status"].asString() shouldBe "PENDING"
            call(post("/api/quiz/questions").by(player), body + ("wrong" to listOf("blue", "Red", "Brown")), expect = 400)
            call(get("/api/admin/quiz/questions").by(player), expect = 403)
        }

        test("ratings change as in chess") {
            QuizDuels.eloChange(1200, 1200, 1.0) shouldBe 16
            QuizDuels.eloChange(1200, 1200, 0.5) shouldBe 0
            QuizDuels.eloChange(1400, 1200, 1.0) shouldBe 8
            QuizDuels.eloChange(1200, 1400, 1.0) shouldBe 24
        }
    }
}
