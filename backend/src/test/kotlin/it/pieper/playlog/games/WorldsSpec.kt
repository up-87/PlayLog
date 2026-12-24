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
class WorldsSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var userStore: UserStore

    private fun account(name: String) = userStore.create(name, "$name@example.test", "correct horse battery staple").id
    private fun MockHttpServletRequestBuilder.by(userId: UUID) = with(jwt().jwt { it.subject(userId.toString()) }).with(csrf())
    private fun MockHttpServletRequestBuilder.body(json: String) = contentType(MediaType.APPLICATION_JSON).content(json)

    init {
        test("keeps a village, lists it for others with whether its owner is online, and lets them read it") {
            val tag = UUID.randomUUID().toString().take(6)
            val owner = account("wo$tag")
            val visitor = account("wv$tag")
            mockMvc.perform(get("/api/worlds/cove/save").by(owner)).andExpect(status().isNoContent)
            mockMvc.perform(put("/api/worlds/cove/save").by(owner).body("""{"data":"{\"v\":1}"}""")).andExpect(status().isOk)
            mockMvc.perform(get("/api/worlds/cove/save").by(owner)).andExpect(jsonPath("$.data").value("""{"v":1}"""))
            mockMvc.perform(get("/api/worlds/cove/places?query=wo$tag").by(visitor))
                .andExpect(jsonPath("$.places[0].name").value("wo$tag"))
                .andExpect(jsonPath("$.places[0].room").doesNotExist())
            mockMvc.perform(post("/api/worlds/live/cove:plaza").by(owner).body("""{"state":"{}"}""")).andExpect(status().isOk)
            mockMvc.perform(get("/api/worlds/cove/places?query=wo$tag").by(visitor)).andExpect(jsonPath("$.places[0].room").value("cove:plaza"))
            mockMvc.perform(get("/api/worlds/cove/saves/wo$tag").by(visitor)).andExpect(jsonPath("$.data").value("""{"v":1}"""))
            mockMvc.perform(put("/api/worlds/nope/save").by(owner).body("""{"data":"{}"}""")).andExpect(status().isBadRequest)
        }

        test("passes on states and events between the players in a room, not to the one who sent them") {
            val tag = UUID.randomUUID().toString().take(6)
            val a = account("la$tag")
            val b = account("lb$tag")
            val room = "/api/worlds/live/ashen:test-$tag"
            mockMvc.perform(post(room).by(a).body("""{"state":"{\"x\":1}"}""")).andExpect(jsonPath("$.players.length()").value(1))
            mockMvc.perform(post(room).by(b).body("""{"state":"{\"x\":2}","events":["{\"hit\":5}"]}"""))
                .andExpect(jsonPath("$.players.length()").value(2))
                .andExpect(jsonPath("$.players[0].name").value("la$tag"))
                .andExpect(jsonPath("$.events.length()").value(0))
            mockMvc.perform(post(room).by(a).body("""{"state":"{\"x\":1}","after":0}"""))
                .andExpect(jsonPath("$.events.length()").value(1))
                .andExpect(jsonPath("$.events[0].from").value("lb$tag"))
                .andExpect(jsonPath("$.events[0].data").value("""{"hit":5}"""))
                .andExpect(jsonPath("$.players[1].state").value("""{"x":2}"""))
            mockMvc.perform(post("/api/worlds/live/elsewhere").by(a).body("""{"state":"{}"}""")).andExpect(status().isBadRequest)
        }

        test("leaves notes on a board for its owner") {
            val tag = UUID.randomUUID().toString().take(6)
            val owner = account("no$tag")
            val visitor = account("nv$tag")
            mockMvc.perform(post("/api/worlds/cove/notes/no$tag").by(visitor).body("""{"text":"Lovely pond!"}""")).andExpect(status().isOk)
            mockMvc.perform(get("/api/worlds/cove/notes").by(owner))
                .andExpect(jsonPath("$[0].author").value("nv$tag"))
                .andExpect(jsonPath("$[0].text").value("Lovely pond!"))
            mockMvc.perform(post("/api/worlds/cove/notes/no$tag").by(visitor).body("""{"text":"  "}""")).andExpect(status().isBadRequest)
        }
    }
}
