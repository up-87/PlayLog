package it.pieper.playlog.games

import it.pieper.playlog.PageResponse
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.STAGES
import it.pieper.playlog.jooq.tables.references.STAGE_REPORTS
import it.pieper.playlog.jooq.tables.references.STAGE_VOTES
import it.pieper.playlog.jooq.tables.references.USERS
import it.pieper.playlog.moderation.ActivityAction
import it.pieper.playlog.moderation.ActivityLog
import it.pieper.playlog.moderation.ActivityTarget
import org.jooq.DSLContext
import org.jooq.Record
import org.jooq.impl.DSL
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Which stages a list shows: the team's picks, the best rated, the newest, or the reader's own. */
enum class StageList { CURATED, TOP, NEW, MINE }

enum class Vote { UP, DOWN }

enum class StageReportStatus { OPEN, RESOLVED, DISMISSED }

data class SaveStageRequest(val code: String, val title: String)

data class VoteRequest(val vote: Vote?)

data class StageReportRequest(val note: String)

data class CurateRequest(val curated: Boolean)

/** Ends a report; [remove] also takes the stage away. */
data class HandleStageReportRequest(val status: StageReportStatus, val remove: Boolean = false)

data class StageResponse(
    val id: UUID,
    val game: String,
    val code: String,
    val title: String,
    /** The author's name, as long as the account exists. */
    val author: String?,
    val mine: Boolean,
    val curated: Boolean,
    val up: Int,
    val down: Int,
    /** How the reader rated it, if at all. */
    val vote: Vote?,
    val createdAt: OffsetDateTime,
)

/** Saving a code: the stage, and whether it was new or someone had saved the code before. */
data class SavedStage(val stage: StageResponse, val created: Boolean)

data class StageReportResponse(
    val id: UUID,
    val stage: StageResponse,
    val reporter: String?,
    val note: String,
    val status: StageReportStatus,
    val handledBy: String?,
    val handledAt: OffsetDateTime?,
    val createdAt: OffsetDateTime,
)

/**
 * The stages built in the games' editors: saved by their authors, rated with a thumb by everyone,
 * reported where something is wrong, curated or taken away by the team.
 */
@Service
class Stages(private val dsl: DSLContext, private val userStore: UserStore, private val log: ActivityLog) {
    private val ups = DSL.count().filterWhere(STAGE_VOTES.UP.isTrue)
    private val downs = DSL.count().filterWhere(STAGE_VOTES.UP.isFalse)

    @Transactional
    fun save(userId: UUID, game: String, request: SaveStageRequest): SavedStage {
        require(game in EDITOR_GAMES) { "This game has no editor." }
        val code = request.code.trim().uppercase()
        require(CODE.matches(code)) { "A stage is saved by its code from the editor." }
        val title = request.title.trim().replace(Regex("\\s+"), " ")
        require(title.length in 1..MAX_TITLE) { "A title has 1 to 60 characters." }
        userStore.requiredUser(userId)
        val existing = dsl.selectFrom(STAGES).where(STAGES.GAME.eq(game), STAGES.CODE.eq(code)).fetchOne()
        if (existing != null) {
            if (existing.removedAt != null) throw ResponseStatusException(HttpStatus.CONFLICT, "This stage was taken away and cannot be saved again.")
            return SavedStage(stage(userId, existing.id!!), false)
        }
        val id = UUID.randomUUID()
        dsl.insertInto(STAGES)
            .set(STAGES.ID, id)
            .set(STAGES.GAME, game)
            .set(STAGES.CODE, code)
            .set(STAGES.AUTHOR_ID, userId)
            .set(STAGES.TITLE, title)
            .set(STAGES.CREATED_AT, now())
            .execute()
        return SavedStage(stage(userId, id), true)
    }

    @Transactional(readOnly = true)
    fun list(userId: UUID, game: String, list: StageList, page: Int, size: Int): PageResponse<StageResponse> {
        val pageSize = size.coerceIn(1, 50)
        val current = page.coerceAtLeast(1)
        var where = STAGES.GAME.eq(game).and(STAGES.REMOVED_AT.isNull)
        where = when (list) {
            StageList.CURATED -> where.and(STAGES.CURATED_AT.isNotNull)
            StageList.MINE -> where.and(STAGES.AUTHOR_ID.eq(userId))
            else -> where
        }
        val total = dsl.fetchCount(STAGES, where).toLong()
        val order = when (list) {
            StageList.CURATED -> listOf(STAGES.CURATED_AT.desc())
            StageList.TOP -> listOf(ups.minus(downs).desc(), ups.desc(), STAGES.CREATED_AT.desc())
            else -> listOf(STAGES.CREATED_AT.desc())
        }
        val items = select(userId).where(where).groupBy(STAGES.ID, USERS.USERNAME).orderBy(order)
            .limit(pageSize).offset((current - 1) * pageSize)
            .fetch { response(userId, it) }
        return PageResponse(items, current, pageSize, total, ((total + pageSize - 1) / pageSize).toInt())
    }

    /** Rates a stage up or down, or with no vote takes the rating back. Not one's own. */
    @Transactional
    fun vote(userId: UUID, stageId: UUID, vote: Vote?): StageResponse {
        val stage = listed(stageId)
        if (stage.authorId == userId) throw ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot rate your own stage.")
        if (vote == null) {
            dsl.deleteFrom(STAGE_VOTES).where(STAGE_VOTES.STAGE_ID.eq(stageId), STAGE_VOTES.USER_ID.eq(userId)).execute()
        } else {
            dsl.insertInto(STAGE_VOTES)
                .set(STAGE_VOTES.STAGE_ID, stageId)
                .set(STAGE_VOTES.USER_ID, userId)
                .set(STAGE_VOTES.UP, vote == Vote.UP)
                .set(STAGE_VOTES.CREATED_AT, now())
                .onConflict(STAGE_VOTES.STAGE_ID, STAGE_VOTES.USER_ID).doUpdate()
                .set(STAGE_VOTES.UP, vote == Vote.UP)
                .execute()
        }
        return stage(userId, stageId)
    }

    /** Reports a stage to the team; a second open report by the same account changes nothing. */
    @Transactional
    fun report(userId: UUID, stageId: UUID, request: StageReportRequest) {
        val note = request.note.trim()
        require(note.isNotEmpty()) { "Say briefly what is wrong." }
        require(note.length <= MAX_NOTE) { "A note has at most 500 characters." }
        val stage = listed(stageId)
        if (stage.authorId == userId) throw ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot report your own stage.")
        val repeated = dsl.fetchExists(
            STAGE_REPORTS,
            STAGE_REPORTS.STAGE_ID.eq(stageId).and(STAGE_REPORTS.REPORTER_ID.eq(userId)).and(STAGE_REPORTS.STATUS.eq(StageReportStatus.OPEN.name)),
        )
        if (repeated) return
        dsl.insertInto(STAGE_REPORTS)
            .set(STAGE_REPORTS.ID, UUID.randomUUID())
            .set(STAGE_REPORTS.STAGE_ID, stageId)
            .set(STAGE_REPORTS.REPORTER_ID, userId)
            .set(STAGE_REPORTS.NOTE, note)
            .set(STAGE_REPORTS.CREATED_AT, now())
            .execute()
    }

    /** Takes a stage away: its author may, and the team. Its open reports end as resolved. */
    @Transactional
    fun remove(userId: UUID, stageId: UUID) {
        val stage = listed(stageId)
        val actor = userStore.requiredUser(userId)
        if (stage.authorId != userId && !actor.staff) throw ResponseStatusException(HttpStatus.FORBIDDEN, "Only its author and the team may take a stage away.")
        dsl.update(STAGES).set(STAGES.REMOVED_AT, now()).where(STAGES.ID.eq(stageId)).execute()
        if (actor.staff && stage.authorId != userId) log.record(userId, ActivityAction.STAGE_REMOVED, ActivityTarget.STAGE, stageId, stage.title)
        dsl.update(STAGE_REPORTS)
            .set(STAGE_REPORTS.STATUS, StageReportStatus.RESOLVED.name)
            .set(STAGE_REPORTS.HANDLED_BY, userId)
            .set(STAGE_REPORTS.HANDLED_AT, now())
            .where(STAGE_REPORTS.STAGE_ID.eq(stageId), STAGE_REPORTS.STATUS.eq(StageReportStatus.OPEN.name))
            .execute()
    }

    /** The team picks a stage for the curated list, or takes it off. */
    @Transactional
    fun curate(userId: UUID, stageId: UUID, curated: Boolean): StageResponse {
        userStore.requireStaff(userId)
        val stage = listed(stageId)
        dsl.update(STAGES)
            .set(STAGES.CURATED_AT, if (curated) now() else null)
            .set(STAGES.CURATED_BY, if (curated) userId else null)
            .where(STAGES.ID.eq(stageId))
            .execute()
        log.record(userId, if (curated) ActivityAction.STAGE_CURATED else ActivityAction.STAGE_UNCURATED, ActivityTarget.STAGE, stageId, stage.title)
        return stage(userId, stageId)
    }

    @Transactional(readOnly = true)
    fun reports(userId: UUID, status: StageReportStatus?, page: Int, size: Int): PageResponse<StageReportResponse> {
        userStore.requireStaff(userId)
        val reporter = USERS.`as`("reporter")
        val handler = USERS.`as`("handler")
        val where = status?.let { STAGE_REPORTS.STATUS.eq(it.name) } ?: DSL.noCondition()
        val pageSize = size.coerceIn(1, 100)
        val current = page.coerceAtLeast(1)
        val total = dsl.fetchCount(STAGE_REPORTS, where).toLong()
        val open = DSL.`when`(STAGE_REPORTS.STATUS.eq(StageReportStatus.OPEN.name), 0).otherwise(1)
        val rows = dsl.select(STAGE_REPORTS.asterisk(), reporter.USERNAME, handler.USERNAME)
            .from(STAGE_REPORTS)
            .leftJoin(reporter).on(reporter.ID.eq(STAGE_REPORTS.REPORTER_ID))
            .leftJoin(handler).on(handler.ID.eq(STAGE_REPORTS.HANDLED_BY))
            .where(where)
            // What is open first, what waited longest before.
            .orderBy(open, STAGE_REPORTS.CREATED_AT)
            .limit(pageSize).offset((current - 1) * pageSize)
            .fetch()
        val items = rows.map { row ->
            StageReportResponse(
                row[STAGE_REPORTS.ID]!!, stage(userId, row[STAGE_REPORTS.STAGE_ID]!!, removedToo = true), row[reporter.USERNAME],
                row[STAGE_REPORTS.NOTE]!!, StageReportStatus.valueOf(row[STAGE_REPORTS.STATUS]!!), row[handler.USERNAME],
                row[STAGE_REPORTS.HANDLED_AT], row[STAGE_REPORTS.CREATED_AT]!!,
            )
        }
        return PageResponse(items, current, pageSize, total, ((total + pageSize - 1) / pageSize).toInt())
    }

    @Transactional
    fun handle(userId: UUID, reportId: UUID, request: HandleStageReportRequest) {
        require(request.status != StageReportStatus.OPEN) { "A report ends as resolved or dismissed." }
        userStore.requireStaff(userId)
        val report = dsl.selectFrom(STAGE_REPORTS).where(STAGE_REPORTS.ID.eq(reportId)).fetchOne()
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "Report was not found.")
        val stage = dsl.selectFrom(STAGES).where(STAGES.ID.eq(report.stageId)).fetchSingle()
        if (request.remove && stage.removedAt == null) remove(userId, stage.id!!)
        val ended = dsl.update(STAGE_REPORTS)
            .set(STAGE_REPORTS.STATUS, request.status.name)
            .set(STAGE_REPORTS.HANDLED_BY, userId)
            .set(STAGE_REPORTS.HANDLED_AT, now())
            .where(STAGE_REPORTS.ID.eq(reportId), STAGE_REPORTS.STATUS.eq(StageReportStatus.OPEN.name))
            .execute()
        if (ended == 1) {
            val action = if (request.status == StageReportStatus.RESOLVED) ActivityAction.STAGE_REPORT_RESOLVED else ActivityAction.STAGE_REPORT_DISMISSED
            log.record(userId, action, ActivityTarget.STAGE, stage.id, stage.title, report.note)
        }
    }

    private fun listed(stageId: UUID) =
        dsl.selectFrom(STAGES).where(STAGES.ID.eq(stageId), STAGES.REMOVED_AT.isNull).fetchOne()
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "Stage was not found.")

    private fun select(userId: UUID) =
        dsl.select(STAGES.asterisk(), USERS.USERNAME, ups, downs, DSL.boolOr(STAGE_VOTES.UP).filterWhere(STAGE_VOTES.USER_ID.eq(userId)).`as`("mine"))
            .from(STAGES)
            .leftJoin(USERS).on(USERS.ID.eq(STAGES.AUTHOR_ID))
            .leftJoin(STAGE_VOTES).on(STAGE_VOTES.STAGE_ID.eq(STAGES.ID))

    private fun stage(userId: UUID, stageId: UUID, removedToo: Boolean = false): StageResponse =
        select(userId).where(STAGES.ID.eq(stageId).and(if (removedToo) DSL.noCondition() else STAGES.REMOVED_AT.isNull))
            .groupBy(STAGES.ID, USERS.USERNAME)
            .fetchSingle { response(userId, it) }

    private fun response(userId: UUID, row: Record): StageResponse {
        val mine = row.get("mine", Boolean::class.javaObjectType)
        return StageResponse(
            row[STAGES.ID]!!, row[STAGES.GAME]!!, row[STAGES.CODE]!!, row[STAGES.TITLE]!!, row[USERS.USERNAME],
            row[STAGES.AUTHOR_ID] == userId, row[STAGES.CURATED_AT] != null, row[ups], row[downs],
            mine?.let { if (it) Vote.UP else Vote.DOWN }, row[STAGES.CREATED_AT]!!,
        )
    }

    private fun now() = OffsetDateTime.now(ZoneOffset.UTC)

    companion object {
        /** The games with an editor, whose codes can be saved as stages. */
        val EDITOR_GAMES = setOf("jam", "push", "breaker", "swarm", "swap")
        const val MAX_TITLE = 60
        const val MAX_NOTE = 500
        private val CODE = Regex("^[A-Z0-9]{4,16}$")
    }
}

@RestController
class StagesController(private val stages: Stages) {
    @PostMapping("/api/games/{game}/stages")
    fun save(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String, @RequestBody request: SaveStageRequest) =
        stages.save(jwt.userId(), game, request)

    @GetMapping("/api/games/{game}/stages")
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable game: String,
        @RequestParam(defaultValue = "CURATED") list: StageList,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = stages.list(jwt.userId(), game, list, page, size)

    @PutMapping("/api/games/stages/{id}/vote")
    fun vote(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: VoteRequest) = stages.vote(jwt.userId(), id, request.vote)

    @PostMapping("/api/games/stages/{id}/reports")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun report(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: StageReportRequest) = stages.report(jwt.userId(), id, request)

    @DeleteMapping("/api/games/stages/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun remove(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = stages.remove(jwt.userId(), id)

    @PutMapping("/api/admin/stages/{id}/curated")
    fun curate(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: CurateRequest) = stages.curate(jwt.userId(), id, request.curated)

    @GetMapping("/api/admin/stage-reports")
    fun reports(
        @AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) status: StageReportStatus?,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = stages.reports(jwt.userId(), status, page, size)

    @PostMapping("/api/admin/stage-reports/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun handle(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: HandleStageReportRequest) = stages.handle(jwt.userId(), id, request)
}
