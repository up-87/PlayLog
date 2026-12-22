package it.pieper.playlog.games

import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import io.kotest.matchers.shouldBe
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.notifications.NotificationService
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.ObjectMapper
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CorrespondenceSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore
    @Autowired private lateinit var notifications: NotificationService
    @Autowired private lateinit var json: ObjectMapper

    private fun tag() = UUID.randomUUID().toString().take(6)
    private fun account(name: String) = userStore.create(name, "$name@example.test", "correct horse battery staple").id
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())

    private fun send(userId: UUID, path: String, body: String? = null): ResultActions =
        mockMvc.perform(post(path).by(userId).contentType(MediaType.APPLICATION_JSON).content(body ?: "{}"))

    private fun idOf(result: ResultActions): String = json.readTree(result.andReturn().response.contentAsString).path("summary").path("id").asString()

    private fun start(userId: UUID, opponent: String? = null, waiting: String = "[0]") =
        idOf(send(userId, "/api/matches", """{"game":"four","seed":"ABCD12","waiting":$waiting${opponent?.let { ""","opponent":"$it"""" } ?: ""}}""").andExpect(status().isOk))

    private fun move(userId: UUID, id: String, ply: Int, column: Int, waiting: String, over: Boolean = false, winner: Int? = null) =
        send(userId, "/api/matches/$id/moves", """{"ply":$ply,"action":{"move":$column},"waiting":$waiting,"over":$over,"winner":${winner ?: "null"}}""")

    init {
        test("a link's game: the host may move first, whoever opens the link takes the other seat, and moves go by turn") {
            val t = tag()
            val host = account("cm1$t")
            val guest = account("cm2$t")
            val late = account("cm3$t")
            val id = start(host)
            move(host, id, 0, 3, "[1]").andExpect(status().isOk).andExpect(jsonPath("$.summary.status").value("OPEN"))
            // Anyone signed in sees the open game, to take its seat.
            mockMvc.perform(get("/api/matches/$id").by(guest)).andExpect(status().isOk).andExpect(jsonPath("$.summary.you").value(-1))
            send(guest, "/api/matches/$id/join").andExpect(status().isOk)
                .andExpect(jsonPath("$.summary.you").value(1))
                .andExpect(jsonPath("$.summary.yourTurn").value(true))
                .andExpect(jsonPath("$.moves[0].action.move").value(3))
            send(late, "/api/matches/$id/join").andExpect(status().isConflict)
            mockMvc.perform(get("/api/matches/$id").by(late)).andExpect(status().isNotFound)
            // Out of turn, or on a move that is not the next, nothing counts.
            move(host, id, 1, 4, "[1]").andExpect(status().isConflict)
            move(guest, id, 0, 4, "[0]").andExpect(status().isConflict)
            move(guest, id, 1, 4, "[0]").andExpect(status().isOk).andExpect(jsonPath("$.summary.ply").value(2))
            notifications.list(host).first().subject shouldBe "$id four cm2$t"
            // The host's winning move ends it; the guest hears they lost.
            move(host, id, 2, 3, "[]", over = true, winner = 0).andExpect(status().isOk)
                .andExpect(jsonPath("$.summary.status").value("FINISHED"))
                .andExpect(jsonPath("$.summary.winner").value(0))
            notifications.list(guest).first().subject shouldBe "$id LOST four cm1$t"
            move(guest, id, 3, 1, "[0]").andExpect(status().isConflict)
            mockMvc.perform(get("/api/matches").by(guest)).andExpect(status().isOk)
                .andExpect(jsonPath("$.matches[0].id").value(id))
                .andExpect(jsonPath("$.opponents[0]").value("cm1$t"))
        }

        test("a game asked for by name: the one named hears of it, and may decline before moving") {
            val t = tag()
            val host = account("cm4$t")
            val guest = account("cm5$t")
            val id = start(host, opponent = "cm5$t", waiting = "[1]")
            notifications.list(guest).first().subject shouldBe "$id four cm4$t"
            mockMvc.perform(get("/api/matches").by(guest)).andExpect(jsonPath("$.matches[0].yourTurn").value(true))
            send(guest, "/api/matches/$id/resign").andExpect(status().isOk).andExpect(jsonPath("$.summary.status").value("DECLINED"))
            notifications.list(host).first().subject shouldBe "$id DECLINED four cm5$t"
        }

        test("giving up hands the other the win; an open game nobody took is thrown away") {
            val t = tag()
            val host = account("cm6$t")
            val guest = account("cm7$t")
            val id = start(host, opponent = "cm7$t")
            move(host, id, 0, 2, "[1]").andExpect(status().isOk)
            move(guest, id, 1, 2, "[0]").andExpect(status().isOk)
            send(guest, "/api/matches/$id/resign").andExpect(status().isOk)
                .andExpect(jsonPath("$.summary.winner").value(0))
                .andExpect(jsonPath("$.summary.resigned").value(1))
            val open = start(host)
            send(host, "/api/matches/$open/resign").andExpect(status().isOk)
            mockMvc.perform(get("/api/matches/$open").by(host)).andExpect(status().isNotFound)
        }

        test("only the games of two, a sane seed, a real opponent and not oneself") {
            val t = tag()
            val host = account("cm8$t")
            send(host, "/api/matches", """{"game":"skat","seed":"ABCD12","waiting":[0]}""").andExpect(status().isBadRequest)
            send(host, "/api/matches", """{"game":"chess","seed":"a b","waiting":[0]}""").andExpect(status().isBadRequest)
            send(host, "/api/matches", """{"game":"chess","seed":"ABCD12","waiting":[0],"opponent":"nobody$t"}""").andExpect(status().isNotFound)
            send(host, "/api/matches", """{"game":"chess","seed":"ABCD12","waiting":[0],"opponent":"cm8$t"}""").andExpect(status().isBadRequest)
        }

        test("needs a signed-in player") {
            mockMvc.perform(get("/api/matches")).andExpect(status().isUnauthorized)
        }
    }
}
