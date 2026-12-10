package it.pieper.playlog.peer

import io.kotest.core.extensions.Extension
import io.kotest.core.spec.style.FunSpec
import io.kotest.extensions.spring.SpringExtension
import io.kotest.matchers.shouldBe
import it.pieper.loglib.federation.PeerDelivery
import it.pieper.loglib.peer.PeerEventType
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.games.Outcome
import it.pieper.playlog.games.PlaySessionRequest
import it.pieper.playlog.games.PlaySessions
import it.pieper.playlog.jooq.tables.references.USERS
import org.jooq.DSLContext
import org.springframework.beans.factory.annotation.Autowired
import tools.jackson.databind.JsonNode
import java.time.OffsetDateTime
import java.util.UUID

@PeerTest
class MediaLogTimeSpec : FunSpec() {
    override fun extensions(): List<Extension> = listOf(SpringExtension)

    @Autowired private lateinit var sessions: PlaySessions
    @Autowired private lateinit var userStore: UserStore
    @Autowired private lateinit var dsl: DSLContext
    @Autowired private lateinit var delivery: PeerDelivery
    @Autowired private lateinit var members: FakeMembers

    private fun account(language: String): UUID {
        val name = "m" + UUID.randomUUID().toString().replace("-", "").take(10)
        val id = userStore.create(name, "$name@example.test", "correct horse battery staple").id
        dsl.update(USERS).set(USERS.LANGUAGE, language).where(USERS.ID.eq(id)).execute()
        return id
    }

    private fun game(game: String, seconds: Int, id: UUID = UUID.randomUUID()) = PlaySessionRequest(
        id, game, "medium", "K7F3Q2", if (game == "words") "en" else null,
        OffsetDateTime.parse("2026-12-09T10:00:00Z"), OffsetDateTime.parse("2026-12-09T10:00:00Z").plusSeconds(seconds.toLong()),
        seconds, Outcome.WON, null,
    )

    /** What MediaLog received for [account], once the outbox is delivered; PlaceLog gets none of it. */
    private fun sent(account: UUID): List<JsonNode> {
        delivery.deliver()
        members.placeLog.delivered.none { it.type == PeerEventType.PLAY_SESSION.name } shouldBe true
        return members.mediaLog.delivered.filter { it.type == PeerEventType.PLAY_SESSION.name && it.accountId == account }.sortedBy { it.seq }.map { it.data }
    }

    init {
        test("each new game goes to MediaLog once, named in the account's language") {
            val account = account("de")
            val sudoku = game("sudoku", 600)
            sessions.record(account, listOf(sudoku, game("words", 90), game("runner", 0))) shouldBe 3
            sessions.record(account, listOf(sudoku)) shouldBe 0

            val data = sent(account)
            data.map { it.path("gameName").asString() } shouldBe listOf("Sudoku", "Wortraten")
            data.map { it.path("seconds").asInt() } shouldBe listOf(600, 90)
            data.first().path("id").asString() shouldBe sudoku.id.toString()
            data.first().path("outcome").asString() shouldBe "WON"
        }

        test("a language without texts falls back to the English names") {
            val account = account("fr")
            sessions.record(account, listOf(game("codebreaker", 120)))
            sent(account).single().path("gameName").asString() shouldBe "Code Breaker"
        }
    }
}
