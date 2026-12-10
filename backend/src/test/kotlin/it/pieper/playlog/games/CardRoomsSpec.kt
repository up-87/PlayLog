package it.pieper.playlog.games

import tools.jackson.databind.ObjectMapper
import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldMatch
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.http.MediaType
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CardRoomsSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var mockMvc: MockMvc

    @Autowired private lateinit var json: ObjectMapper

    private fun body(value: Any) = json.writeValueAsString(value)

    init {
        test("a host opens a room for its offer, a player answers it once, and the host takes the answer") {
            val opened = mockMvc.perform(post("/public/cards/rooms").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("offer" to "Offer1"))))
                .andExpect(status().isOk).andReturn().response.contentAsString
            val room = json.readTree(opened)
            val code = room["code"].asText()
            val secret = room["secret"].asText()
            code shouldMatch Regex("^[A-Z]{4}$")

            mockMvc.perform(get("/public/cards/rooms/${code.lowercase()}")).andExpect(status().isOk)
                .andExpect(jsonPath("$.offer").value("Offer1")).andExpect(jsonPath("$.version").value(0))
            mockMvc.perform(get("/public/cards/rooms/$code/answer").param("secret", secret)).andExpect(status().isNoContent)
            mockMvc.perform(post("/public/cards/rooms/$code/answer").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("version" to 0, "answer" to "Answer1"))))
                .andExpect(status().isOk)
            // A second player answering the same offer has to wait for the next one.
            mockMvc.perform(post("/public/cards/rooms/$code/answer").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("version" to 0, "answer" to "Answer2"))))
                .andExpect(status().isConflict)
            mockMvc.perform(get("/public/cards/rooms/$code/answer").param("secret", "wrong")).andExpect(status().isForbidden)
            mockMvc.perform(get("/public/cards/rooms/$code/answer").param("secret", secret)).andExpect(status().isOk)
                .andExpect(jsonPath("$.answer").value("Answer1"))
            // Taken, the offer still counts as answered until the host puts its next one.
            mockMvc.perform(post("/public/cards/rooms/$code/answer").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("version" to 0, "answer" to "Answer3"))))
                .andExpect(status().isConflict)

            mockMvc.perform(put("/public/cards/rooms/$code").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("secret" to secret, "offer" to "Offer2"))))
                .andExpect(status().isOk)
            mockMvc.perform(get("/public/cards/rooms/$code")).andExpect(jsonPath("$.version").value(1))
            mockMvc.perform(post("/public/cards/rooms/$code/answer").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("version" to 1, "answer" to "Answer3"))))
                .andExpect(status().isOk)
            mockMvc.perform(delete("/public/cards/rooms/$code").param("secret", secret)).andExpect(status().isNoContent)
            mockMvc.perform(get("/public/cards/rooms/$code")).andExpect(status().isNotFound)
        }

        test("refuses what is no pairing code") {
            mockMvc.perform(post("/public/cards/rooms").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("offer" to "<script>"))))
                .andExpect(status().isBadRequest)
            mockMvc.perform(post("/public/cards/rooms").contentType(MediaType.APPLICATION_JSON).content(body(mapOf("offer" to "A".repeat(3000)))))
                .andExpect(status().isBadRequest)
        }
    }
}
