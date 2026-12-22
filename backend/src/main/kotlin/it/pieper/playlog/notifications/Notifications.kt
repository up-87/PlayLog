package it.pieper.playlog.notifications

import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.NOTIFICATIONS
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** What an account can be told; the database lists the same. */
enum class NotificationType {
    /** A version of the terms the account accepted was withdrawn before it came into force; [NotificationResponse.subject] is its date. */
    TERMS_WITHDRAWN,
    /** It is the account's turn in a quiz duel; [NotificationResponse.subject] is `<duel id> <opponent>`. */
    QUIZ_TURN,
    /** A quiz duel ended; [NotificationResponse.subject] is `<duel id> <WON|LOST|DRAW> <opponent>`. */
    QUIZ_RESULT,
    /** It is the account's turn in a game by correspondence; [NotificationResponse.subject] is `<match id> <game> <opponent>`. */
    MATCH_TURN,
    /** A game by correspondence ended; [NotificationResponse.subject] is `<match id> <WON|LOST|DRAW|DECLINED> <game> <opponent>`. */
    MATCH_RESULT,
}

data class NotificationResponse(
    val id: UUID,
    val type: NotificationType,
    /** What it is about, e.g. the date of a withdrawn version of the terms. */
    val subject: String?,
    val read: Boolean,
    val createdAt: OffsetDateTime,
)

/** The notifications of the bell menu: each account's own, newest first, until it throws them away. */
@Service
class NotificationService(private val dsl: DSLContext) {
    @Transactional(readOnly = true)
    fun list(userId: UUID): List<NotificationResponse> =
        dsl.selectFrom(NOTIFICATIONS)
            .where(NOTIFICATIONS.USER_ID.eq(userId))
            .orderBy(NOTIFICATIONS.CREATED_AT.desc())
            .limit(LISTED)
            .fetch { NotificationResponse(it.id!!, NotificationType.valueOf(it.type!!), it.subject, it.readAt != null, it.createdAt!!) }

    @Transactional
    fun markAllRead(userId: UUID) {
        dsl.update(NOTIFICATIONS)
            .set(NOTIFICATIONS.READ_AT, now())
            .where(NOTIFICATIONS.USER_ID.eq(userId), NOTIFICATIONS.READ_AT.isNull)
            .execute()
    }

    @Transactional
    fun dismissAll(userId: UUID) {
        dsl.deleteFrom(NOTIFICATIONS).where(NOTIFICATIONS.USER_ID.eq(userId)).execute()
    }

    /** Tells each account in [userIds] that the version of the terms of [version] it accepted was withdrawn before coming into force. */
    fun termsWithdrawn(userIds: Collection<UUID>, version: LocalDate) =
        userIds.forEach { insert(it, NotificationType.TERMS_WITHDRAWN, version.toString()) }

    /** Tells [userId] of its turn in [duelId] against [opponent], in place of what it was told of the duel before. */
    fun quizTurn(userId: UUID, duelId: UUID, opponent: String) {
        forgetDuel(userId, duelId)
        insert(userId, NotificationType.QUIZ_TURN, "$duelId $opponent")
    }

    /** Tells [userId] how [duelId] against [opponent] ended: WON, LOST or DRAW. */
    fun quizResult(userId: UUID, duelId: UUID, outcome: String, opponent: String) {
        forgetDuel(userId, duelId)
        insert(userId, NotificationType.QUIZ_RESULT, "$duelId $outcome $opponent")
    }

    /** Takes back what [userId] was told of [duelId] (a quiz duel or a game by correspondence), e.g. once it took its turn. */
    fun forgetDuel(userId: UUID, duelId: UUID) {
        dsl.deleteFrom(NOTIFICATIONS)
            .where(NOTIFICATIONS.USER_ID.eq(userId), NOTIFICATIONS.TYPE.`in`(NotificationType.QUIZ_TURN.name, NotificationType.QUIZ_RESULT.name, NotificationType.MATCH_TURN.name, NotificationType.MATCH_RESULT.name))
            .and(NOTIFICATIONS.SUBJECT.startsWith("$duelId "))
            .execute()
    }

    /** Tells [userId] of its turn in the game by correspondence [matchId] of [game] against [opponent], in place of what it was told of it before. */
    fun matchTurn(userId: UUID, matchId: UUID, game: String, opponent: String) {
        forgetDuel(userId, matchId)
        insert(userId, NotificationType.MATCH_TURN, "$matchId $game $opponent")
    }

    /** Tells [userId] how the game by correspondence [matchId] ended: WON, LOST, DRAW, or DECLINED when the one asked would not play. */
    fun matchResult(userId: UUID, matchId: UUID, outcome: String, game: String, opponent: String) {
        forgetDuel(userId, matchId)
        insert(userId, NotificationType.MATCH_RESULT, "$matchId $outcome $game $opponent")
    }

    private fun insert(userId: UUID, type: NotificationType, subject: String?) {
        dsl.insertInto(NOTIFICATIONS)
            .set(NOTIFICATIONS.ID, UUID.randomUUID())
            .set(NOTIFICATIONS.USER_ID, userId)
            .set(NOTIFICATIONS.TYPE, type.name)
            .set(NOTIFICATIONS.SUBJECT, subject?.take(SUBJECT_LENGTH))
            .set(NOTIFICATIONS.CREATED_AT, now())
            .execute()
    }

    private fun now() = OffsetDateTime.now(ZoneOffset.UTC)

    private companion object {
        const val LISTED = 50
        const val SUBJECT_LENGTH = 600
    }
}

@RestController
@RequestMapping("/api/notifications")
class NotificationController(private val notifications: NotificationService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt) = notifications.list(jwt.userId())

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun markAllRead(@AuthenticationPrincipal jwt: Jwt) = notifications.markAllRead(jwt.userId())

    /** Throws the notifications away. */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun dismissAll(@AuthenticationPrincipal jwt: Jwt) = notifications.dismissAll(jwt.userId())
}
