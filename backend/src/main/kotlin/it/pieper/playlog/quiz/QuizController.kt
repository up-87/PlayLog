package it.pieper.playlog.quiz

import it.pieper.playlog.auth.security.userId
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@RestController
@RequestMapping("/api/quiz")
class QuizController(private val duels: QuizDuels) {
    @GetMapping("/me")
    fun profile(@AuthenticationPrincipal jwt: Jwt) = duels.profile(jwt.userId())

    @PutMapping("/settings")
    fun settings(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: QuizSettings) = duels.settings(jwt.userId(), request)

    @GetMapping("/ranking")
    fun ranking(@AuthenticationPrincipal jwt: Jwt, @RequestParam(defaultValue = "20") limit: Int) = duels.ranking(jwt.userId(), limit)

    @GetMapping("/duels")
    fun list(@AuthenticationPrincipal jwt: Jwt) = duels.duels(jwt.userId())

    /** Every duel that ended, for both its players. */
    @GetMapping("/history")
    fun history(@AuthenticationPrincipal jwt: Jwt, @RequestParam(defaultValue = "1") page: Int, @RequestParam(defaultValue = "20") size: Int) =
        duels.history(jwt.userId(), page, size)

    @PostMapping("/duels")
    fun start(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: StartDuelRequest) = duels.start(jwt.userId(), request)

    @GetMapping("/duels/{id}")
    fun duel(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = duels.duel(jwt.userId(), id)

    @PostMapping("/duels/{id}/category")
    fun choose(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: ChooseRequest) = duels.choose(jwt.userId(), id, request.categoryId)

    /** The question to answer: the one shown already, or the next, its clock starting now. */
    @PostMapping("/duels/{id}/question")
    fun question(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = duels.question(jwt.userId(), id)

    @PostMapping("/duels/{id}/answer")
    fun answer(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: AnswerRequest) = duels.answer(jwt.userId(), id, request)

    @PostMapping("/duels/{id}/give-up")
    fun giveUp(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = duels.giveUp(jwt.userId(), id)
}
