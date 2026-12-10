package it.pieper.playlog.quiz

import it.pieper.playlog.PageResponse
import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.QUIZ_CATEGORIES
import it.pieper.playlog.jooq.tables.references.QUIZ_QUESTIONS
import it.pieper.playlog.jooq.tables.references.USERS
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.slf4j.LoggerFactory
import org.springframework.boot.context.event.ApplicationReadyEvent
import org.springframework.context.event.EventListener
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import tools.jackson.databind.ObjectMapper
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

enum class QuestionStatus { ACTIVE, PENDING, RETIRED }

data class CategoryResponse(val id: UUID, val language: String, val slug: String, val name: String, val icon: String, val active: Boolean, val questions: Int)

/** A question as written: [correct] the one right answer, [wrong] the three others. */
data class QuestionRequest(val categoryId: UUID, val question: String, val correct: String, val wrong: List<String>)

data class QuestionResponse(
    val id: UUID,
    val categoryId: UUID,
    val category: String,
    val language: String,
    val question: String,
    val correct: String,
    val wrong: List<String>,
    val status: QuestionStatus,
    val author: String?,
    /** How often it was answered, and how many of those were right: its difficulty. */
    val asked: Int,
    val answeredRight: Int,
    val createdAt: OffsetDateTime,
)

data class QuestionStatusRequest(val status: QuestionStatus)

data class CategoryRequest(val language: String, val slug: String, val name: String, val icon: String = "❓")

data class CategoryActiveRequest(val active: Boolean)

/**
 * The questions: those bundled with PlayLog, added when a release brings them, and those the
 * players suggest and the team takes. Each language has its own categories and questions.
 */
@Service
class QuizBank(private val dsl: DSLContext, private val userStore: UserStore, private val json: ObjectMapper) {
    /** The languages a duel can be played in: those with enough categories to offer. */
    @Transactional(readOnly = true)
    fun languages(): List<String> =
        playable(null).groupBy { it.language }.filterValues { it.size >= MIN_CATEGORIES }.keys.sorted()

    /** The categories of [language] with enough questions for a leg, or of all languages. */
    @Transactional(readOnly = true)
    fun playable(language: String?): List<CategoryResponse> = categories(language).filter { it.active && it.questions >= QuizDuels.QUESTIONS_PER_LEG }

    @Transactional(readOnly = true)
    fun categories(language: String?): List<CategoryResponse> {
        val count = DSL.count(QUIZ_QUESTIONS.ID).filterWhere(QUIZ_QUESTIONS.STATUS.eq(QuestionStatus.ACTIVE.name))
        return dsl.select(QUIZ_CATEGORIES.asterisk(), count)
            .from(QUIZ_CATEGORIES)
            .leftJoin(QUIZ_QUESTIONS).on(QUIZ_QUESTIONS.CATEGORY_ID.eq(QUIZ_CATEGORIES.ID))
            .where(language?.let { QUIZ_CATEGORIES.LANGUAGE.eq(it) } ?: DSL.noCondition())
            .groupBy(QUIZ_CATEGORIES.ID)
            .orderBy(QUIZ_CATEGORIES.LANGUAGE, QUIZ_CATEGORIES.NAME)
            .fetch {
                CategoryResponse(
                    it[QUIZ_CATEGORIES.ID]!!, it[QUIZ_CATEGORIES.LANGUAGE]!!, it[QUIZ_CATEGORIES.SLUG]!!, it[QUIZ_CATEGORIES.NAME]!!,
                    it[QUIZ_CATEGORIES.ICON]!!, it[QUIZ_CATEGORIES.ACTIVE]!!, it[count],
                )
            }
    }

    /** A player's question waits for the team; the team's is asked at once. */
    @Transactional
    fun add(userId: UUID, request: QuestionRequest): QuestionResponse {
        val user = userStore.requiredUser(userId)
        val question = clean(request.question, MAX_QUESTION, "A question has 5 to 300 characters.", min = 5)
        val correct = clean(request.correct, MAX_ANSWER, "An answer has 1 to 120 characters.")
        require(request.wrong.size == 3) { "A question has three wrong answers." }
        val wrong = request.wrong.map { clean(it, MAX_ANSWER, "An answer has 1 to 120 characters.") }
        require((wrong + correct).map { it.lowercase() }.toSet().size == 4) { "The four answers must differ." }
        if (!dsl.fetchExists(QUIZ_CATEGORIES, QUIZ_CATEGORIES.ID.eq(request.categoryId))) {
            throw ResponseStatusException(HttpStatus.NOT_FOUND, "Category was not found.")
        }
        val id = UUID.randomUUID()
        dsl.insertInto(QUIZ_QUESTIONS)
            .set(QUIZ_QUESTIONS.ID, id)
            .set(QUIZ_QUESTIONS.CATEGORY_ID, request.categoryId)
            .set(QUIZ_QUESTIONS.QUESTION, question)
            .set(QUIZ_QUESTIONS.CORRECT, correct)
            .set(QUIZ_QUESTIONS.WRONG1, wrong[0])
            .set(QUIZ_QUESTIONS.WRONG2, wrong[1])
            .set(QUIZ_QUESTIONS.WRONG3, wrong[2])
            .set(QUIZ_QUESTIONS.STATUS, (if (user.staff) QuestionStatus.ACTIVE else QuestionStatus.PENDING).name)
            .set(QUIZ_QUESTIONS.AUTHOR_ID, userId)
            .set(QUIZ_QUESTIONS.CREATED_AT, now())
            .execute()
        return question(id)
    }

    /** The team corrects a question; the counts stay. */
    @Transactional
    fun edit(userId: UUID, questionId: UUID, request: QuestionRequest): QuestionResponse {
        userStore.requireStaff(userId)
        existing(questionId)
        val wrong = request.wrong.map { clean(it, MAX_ANSWER, "An answer has 1 to 120 characters.") }
        require(wrong.size == 3) { "A question has three wrong answers." }
        dsl.update(QUIZ_QUESTIONS)
            .set(QUIZ_QUESTIONS.CATEGORY_ID, request.categoryId)
            .set(QUIZ_QUESTIONS.QUESTION, clean(request.question, MAX_QUESTION, "A question has 5 to 300 characters.", min = 5))
            .set(QUIZ_QUESTIONS.CORRECT, clean(request.correct, MAX_ANSWER, "An answer has 1 to 120 characters."))
            .set(QUIZ_QUESTIONS.WRONG1, wrong[0])
            .set(QUIZ_QUESTIONS.WRONG2, wrong[1])
            .set(QUIZ_QUESTIONS.WRONG3, wrong[2])
            .where(QUIZ_QUESTIONS.ID.eq(questionId))
            .execute()
        return question(questionId)
    }

    /** The team takes a suggested question, or retires one, or asks it again. */
    @Transactional
    fun setStatus(userId: UUID, questionId: UUID, status: QuestionStatus): QuestionResponse {
        userStore.requireStaff(userId)
        existing(questionId)
        dsl.update(QUIZ_QUESTIONS).set(QUIZ_QUESTIONS.STATUS, status.name).where(QUIZ_QUESTIONS.ID.eq(questionId)).execute()
        return question(questionId)
    }

    /** The questions for the team: what waits first, then by how hard they are, the hardest first. */
    @Transactional(readOnly = true)
    fun list(userId: UUID, language: String?, categoryId: UUID?, status: QuestionStatus?, query: String?, page: Int, size: Int): PageResponse<QuestionResponse> {
        userStore.requireStaff(userId)
        var where = DSL.noCondition()
        if (language != null) where = where.and(QUIZ_CATEGORIES.LANGUAGE.eq(language))
        if (categoryId != null) where = where.and(QUIZ_QUESTIONS.CATEGORY_ID.eq(categoryId))
        if (status != null) where = where.and(QUIZ_QUESTIONS.STATUS.eq(status.name))
        if (!query.isNullOrBlank()) where = where.and(QUIZ_QUESTIONS.QUESTION.containsIgnoreCase(query.trim()))
        val pageSize = size.coerceIn(1, 100)
        val current = page.coerceAtLeast(1)
        val total = dsl.fetchCount(DSL.select().from(QUIZ_QUESTIONS).join(QUIZ_CATEGORIES).on(QUIZ_CATEGORIES.ID.eq(QUIZ_QUESTIONS.CATEGORY_ID)).where(where)).toLong()
        val pendingFirst = DSL.`when`(QUIZ_QUESTIONS.STATUS.eq(QuestionStatus.PENDING.name), 0).otherwise(1)
        val rate = QUIZ_QUESTIONS.ANSWERED_RIGHT.cast(Double::class.java).div(DSL.greatest(QUIZ_QUESTIONS.ASKED, DSL.inline(1)))
        val items = select().where(where)
            .orderBy(pendingFirst, DSL.`when`(QUIZ_QUESTIONS.ASKED.eq(0), 1).otherwise(0), rate.asc(), QUIZ_QUESTIONS.CREATED_AT.desc())
            .limit(pageSize).offset((current - 1) * pageSize)
            .fetch { response(it) }
        return PageResponse(items, current, pageSize, total, ((total + pageSize - 1) / pageSize).toInt())
    }

    @Transactional
    fun addCategory(userId: UUID, request: CategoryRequest): CategoryResponse {
        userStore.requireStaff(userId)
        val language = request.language.trim().lowercase()
        require(Regex("^[a-z]{2,3}$").matches(language)) { "A language is given by its code, e.g. en." }
        val slug = request.slug.trim().lowercase()
        require(Regex("^[a-z0-9-]{1,40}$").matches(slug)) { "A short name has letters, digits and dashes." }
        val name = clean(request.name, MAX_CATEGORY, "A name has 1 to 60 characters.")
        if (dsl.fetchExists(QUIZ_CATEGORIES, QUIZ_CATEGORIES.LANGUAGE.eq(language).and(QUIZ_CATEGORIES.SLUG.eq(slug)))) {
            throw ResponseStatusException(HttpStatus.CONFLICT, "This category exists already.")
        }
        val id = UUID.randomUUID()
        dsl.insertInto(QUIZ_CATEGORIES)
            .set(QUIZ_CATEGORIES.ID, id)
            .set(QUIZ_CATEGORIES.LANGUAGE, language)
            .set(QUIZ_CATEGORIES.SLUG, slug)
            .set(QUIZ_CATEGORIES.NAME, name)
            .set(QUIZ_CATEGORIES.ICON, request.icon.trim().take(16).ifEmpty { "❓" })
            .set(QUIZ_CATEGORIES.CREATED_AT, now())
            .execute()
        return categories(language).first { it.id == id }
    }

    @Transactional
    fun setCategoryActive(userId: UUID, categoryId: UUID, active: Boolean): CategoryResponse {
        userStore.requireStaff(userId)
        val language = dsl.select(QUIZ_CATEGORIES.LANGUAGE).from(QUIZ_CATEGORIES).where(QUIZ_CATEGORIES.ID.eq(categoryId)).fetchOne(QUIZ_CATEGORIES.LANGUAGE)
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "Category was not found.")
        dsl.update(QUIZ_CATEGORIES).set(QUIZ_CATEGORIES.ACTIVE, active).where(QUIZ_CATEGORIES.ID.eq(categoryId)).execute()
        return categories(language).first { it.id == categoryId }
    }

    /**
     * Adds the bundled questions a release brings: `quiz/questions.<language>.json`. What was added
     * before stays as the team left it, e.g. retired or corrected.
     */
    @Transactional
    fun importBundled(): Int {
        var added = 0
        PathMatchingResourcePatternResolver().getResources("classpath*:quiz/questions.*.json").forEach { resource ->
            val language = resource.filename!!.removePrefix("questions.").removeSuffix(".json")
            val bundle = resource.inputStream.use { json.readValue(it, Bundle::class.java) }
            bundle.categories.forEach { category ->
                dsl.insertInto(QUIZ_CATEGORIES)
                    .set(QUIZ_CATEGORIES.ID, UUID.randomUUID())
                    .set(QUIZ_CATEGORIES.LANGUAGE, language)
                    .set(QUIZ_CATEGORIES.SLUG, category.slug)
                    .set(QUIZ_CATEGORIES.NAME, category.name)
                    .set(QUIZ_CATEGORIES.ICON, category.icon)
                    .set(QUIZ_CATEGORIES.CREATED_AT, now())
                    .onConflict(QUIZ_CATEGORIES.LANGUAGE, QUIZ_CATEGORIES.SLUG).doNothing()
                    .execute()
                val categoryId = dsl.select(QUIZ_CATEGORIES.ID).from(QUIZ_CATEGORIES)
                    .where(QUIZ_CATEGORIES.LANGUAGE.eq(language), QUIZ_CATEGORIES.SLUG.eq(category.slug))
                    .fetchSingle(QUIZ_CATEGORIES.ID)
                category.questions.forEachIndexed { index, question ->
                    if (question.a.size != 4) error("Bundled question ${category.slug}/${question.k} needs four answers.")
                    added += dsl.insertInto(QUIZ_QUESTIONS)
                        .set(QUIZ_QUESTIONS.ID, UUID.randomUUID())
                        .set(QUIZ_QUESTIONS.CATEGORY_ID, categoryId)
                        .set(QUIZ_QUESTIONS.QUESTION, question.q)
                        .set(QUIZ_QUESTIONS.CORRECT, question.a[0])
                        .set(QUIZ_QUESTIONS.WRONG1, question.a[1])
                        .set(QUIZ_QUESTIONS.WRONG2, question.a[2])
                        .set(QUIZ_QUESTIONS.WRONG3, question.a[3])
                        .set(QUIZ_QUESTIONS.BUNDLE_KEY, "$language:${category.slug}:${question.k ?: index}")
                        .set(QUIZ_QUESTIONS.CREATED_AT, now())
                        .onConflict(QUIZ_QUESTIONS.BUNDLE_KEY).doNothing()
                        .execute()
                }
            }
        }
        return added
    }

    @EventListener(ApplicationReadyEvent::class)
    fun importOnStart() {
        runCatching { importBundled() }
            .onSuccess { if (it > 0) log.info("Added {} bundled quiz questions", it) }
            .onFailure { log.error("The bundled quiz questions could not be added", it) }
    }

    private fun existing(questionId: UUID) {
        if (!dsl.fetchExists(QUIZ_QUESTIONS, QUIZ_QUESTIONS.ID.eq(questionId))) throw ResponseStatusException(HttpStatus.NOT_FOUND, "Question was not found.")
    }

    private fun select() =
        dsl.select(QUIZ_QUESTIONS.asterisk(), QUIZ_CATEGORIES.NAME, QUIZ_CATEGORIES.LANGUAGE, USERS.USERNAME)
            .from(QUIZ_QUESTIONS)
            .join(QUIZ_CATEGORIES).on(QUIZ_CATEGORIES.ID.eq(QUIZ_QUESTIONS.CATEGORY_ID))
            .leftJoin(USERS).on(USERS.ID.eq(QUIZ_QUESTIONS.AUTHOR_ID))

    private fun question(id: UUID) = select().where(QUIZ_QUESTIONS.ID.eq(id)).fetchSingle { response(it) }

    private fun response(row: org.jooq.Record) = QuestionResponse(
        row[QUIZ_QUESTIONS.ID]!!, row[QUIZ_QUESTIONS.CATEGORY_ID]!!, row[QUIZ_CATEGORIES.NAME]!!, row[QUIZ_CATEGORIES.LANGUAGE]!!,
        row[QUIZ_QUESTIONS.QUESTION]!!, row[QUIZ_QUESTIONS.CORRECT]!!,
        listOf(row[QUIZ_QUESTIONS.WRONG1]!!, row[QUIZ_QUESTIONS.WRONG2]!!, row[QUIZ_QUESTIONS.WRONG3]!!),
        QuestionStatus.valueOf(row[QUIZ_QUESTIONS.STATUS]!!), row[USERS.USERNAME],
        row[QUIZ_QUESTIONS.ASKED]!!, row[QUIZ_QUESTIONS.ANSWERED_RIGHT]!!, row[QUIZ_QUESTIONS.CREATED_AT]!!,
    )

    private fun clean(text: String, max: Int, message: String, min: Int = 1): String =
        text.trim().replace(Regex("\\s+"), " ").also { require(it.length in min..max) { message } }

    private fun now() = OffsetDateTime.now(ZoneOffset.UTC)

    /** The bundled file: categories with their questions, each with its right answer first. */
    data class Bundle(val categories: List<BundledCategory> = emptyList())
    data class BundledCategory(val slug: String, val name: String, val icon: String = "❓", val questions: List<BundledQuestion> = emptyList())
    data class BundledQuestion(val k: String? = null, val q: String, val a: List<String>)

    companion object {
        private val log = LoggerFactory.getLogger(QuizBank::class.java)
        /** A duel offers four categories, then four others than the first one taken. */
        const val MIN_CATEGORIES = 5
        const val MAX_QUESTION = 300
        const val MAX_ANSWER = 120
        const val MAX_CATEGORY = 60
    }
}

@RestController
class QuizBankController(private val bank: QuizBank) {
    @GetMapping("/api/quiz/categories")
    fun categories(@RequestParam(required = false) language: String?) = bank.categories(language)

    /** Suggests a question; the team's own is asked at once. */
    @PostMapping("/api/quiz/questions")
    fun add(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: QuestionRequest) = bank.add(jwt.userId(), request)

    @GetMapping("/api/admin/quiz/questions")
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) language: String?,
        @RequestParam(required = false) categoryId: UUID?,
        @RequestParam(required = false) status: QuestionStatus?,
        @RequestParam(required = false) query: String?,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = bank.list(jwt.userId(), language, categoryId, status, query, page, size)

    @PutMapping("/api/admin/quiz/questions/{id}")
    fun edit(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: QuestionRequest) = bank.edit(jwt.userId(), id, request)

    @PutMapping("/api/admin/quiz/questions/{id}/status")
    fun status(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: QuestionStatusRequest) = bank.setStatus(jwt.userId(), id, request.status)

    @PostMapping("/api/admin/quiz/categories")
    fun addCategory(@AuthenticationPrincipal jwt: Jwt, @RequestBody request: CategoryRequest) = bank.addCategory(jwt.userId(), request)

    @PutMapping("/api/admin/quiz/categories/{id}/active")
    fun categoryActive(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @RequestBody request: CategoryActiveRequest) = bank.setCategoryActive(jwt.userId(), id, request.active)
}
