package it.pieper.playlog.quiz

import it.pieper.playlog.Texts
import it.pieper.playlog.jooq.tables.references.USERS
import it.pieper.playlog.moderation.Mailer
import it.pieper.playlog.moderation.OutgoingMail
import it.pieper.playlog.notifications.NotificationService
import it.pieper.playlog.spokenLanguage
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.UUID

/**
 * Tells players of their turn and of results: in the app always, by email too for those who
 * chose it. The emails go out once the duel's change is committed.
 */
@Service
class QuizMessages(private val dsl: DSLContext, private val notifications: NotificationService, private val mailer: Mailer) {
    fun turn(userId: UUID, duelId: UUID, opponent: String) {
        notifications.quizTurn(userId, duelId, opponent)
        mail(userId, duelId, "mail.quizTurn", "opponent" to opponent)
    }

    /** [outcome]: WON, LOST, DRAW, or DECLINED for an invitation not taken. */
    fun result(userId: UUID, duelId: UUID, outcome: String, opponent: String) {
        notifications.quizResult(userId, duelId, outcome, opponent)
        mail(userId, duelId, "mail.quizResult.${outcome.lowercase()}", "opponent" to opponent)
    }

    fun forget(userId: UUID, duelId: UUID) = notifications.forgetDuel(userId, duelId)

    private fun mail(userId: UUID, duelId: UUID, key: String, vararg values: Pair<String, Any?>) {
        val user = dsl.select(USERS.EMAIL, USERS.USERNAME, USERS.LANGUAGE, USERS.QUIZ_MAIL).from(USERS).where(USERS.ID.eq(userId)).fetchOne() ?: return
        val email = user[USERS.EMAIL]
        if (user[USERS.QUIZ_MAIL] != true || email == null) return
        val language = spokenLanguage(user[USERS.LANGUAGE])
        val all = arrayOf("username" to user[USERS.USERNAME], "link" to mailer.link("/quiz/$duelId"), *values)
        val message = OutgoingMail(email, Texts.get("$key.subject", language, *all), Texts.get("$key.text", language, *all))
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(object : TransactionSynchronization {
                override fun afterCommit() { mailer.send(listOf(message)) }
            })
        } else {
            mailer.send(listOf(message))
        }
    }
}
