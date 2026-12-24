package it.pieper.playlog.games

import it.pieper.playlog.auth.application.UserStore
import it.pieper.playlog.auth.security.userId
import it.pieper.playlog.jooq.tables.references.USERS
import it.pieper.playlog.jooq.tables.references.WORLD_NOTES
import it.pieper.playlog.jooq.tables.references.WORLD_SAVES
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

// ── Who is where, live ────────────────────────────────────────────────────────

/** What a player sends several times a second: how they stand ([state], the game's own JSON) and what they did since ([events]); [after] the last event they saw, -1 at first. */
data class LiveSync(val state: String, val events: List<String> = emptyList(), val after: Long = -1)

/** Someone in the room: their [state] as they sent it last, [age] milliseconds ago; [order] who came first (the lowest keeps the room's monsters). */
data class LivePlayer(val name: String, val state: String, val age: Long, val order: Long)

data class LiveEvent(val seq: Long, val from: String, val data: String)

/** The room as the reader finds it: everyone in it (the reader too), what the others did since [LiveSync.after], and where to look from next. */
data class LiveRoom(val you: String, val players: List<LivePlayer>, val events: List<LiveEvent>, val cursor: Long)

/**
 * The live rooms of the online worlds: a village, the plaza, the hunters' town, a hunting ground.
 * Each player sends how they stand and what they did, several times a second, and hears back the
 * others; the server passes it on and understands none of it. Kept in memory alone: a player who
 * stops sending is gone after a few seconds, an empty room soon after.
 */
@Component
class WorldRooms {
    private class Member(val name: String, val order: Long) {
        @Volatile var state = "{}"
        @Volatile var seen: Instant = Instant.now()
    }

    private class Room {
        val members = ConcurrentHashMap<UUID, Member>()
        val events = ArrayDeque<LiveEvent>()
        var seq = 0L
        @Volatile var touched: Instant = Instant.now()
    }

    private val rooms = ConcurrentHashMap<String, Room>()
    private val joins = java.util.concurrent.atomic.AtomicLong()

    fun sync(userId: UUID, name: String, room: String, sync: LiveSync): LiveRoom {
        require(ROOM.matches(room)) { "There is no such room." }
        require(sync.state.length <= MAX_STATE) { "A player's state is at most 4000 characters." }
        require(sync.events.size <= MAX_EVENTS && sync.events.all { it.length <= MAX_EVENT }) { "At most 12 events of 600 characters at once." }
        val now = Instant.now()
        // In one room at a time: coming into one leaves the others.
        for ((key, other) in rooms) if (key != room) other.members.remove(userId)
        val here = rooms.computeIfAbsent(room) {
            if (rooms.size >= MAX_ROOMS) throw ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Too many rooms are open.")
            Room()
        }
        synchronized(here) {
            val member = here.members[userId] ?: run {
                if (here.members.size >= MAX_MEMBERS) throw ResponseStatusException(HttpStatus.CONFLICT, "This place is full.")
                Member(name, joins.incrementAndGet()).also { here.members[userId] = it }
            }
            member.state = sync.state
            member.seen = now
            here.touched = now
            for (data in sync.events) {
                here.events.addLast(LiveEvent(++here.seq, name, data))
                while (here.events.size > KEPT_EVENTS) here.events.removeFirst()
            }
            val since = if (sync.after < 0) here.seq else sync.after
            val events = here.events.filter { it.seq > since && it.from != name }
            val players = here.members.values.filter { Duration.between(it.seen, now) < GONE }.sortedBy { it.order }
                .map { LivePlayer(it.name, it.state, Duration.between(it.seen, now).toMillis(), it.order) }
            return LiveRoom(name, players, events, here.seq)
        }
    }

    fun leave(userId: UUID) {
        for (room in rooms.values) room.members.remove(userId)
    }

    /** Where each player is now, by name: the room's key. */
    fun whereabouts(): Map<String, String> {
        val now = Instant.now()
        val out = HashMap<String, String>()
        for ((key, room) in rooms) for (member in room.members.values) if (Duration.between(member.seen, now) < GONE) out[member.name.lowercase()] = key
        return out
    }

    /** How many are in each room whose key starts with [prefix]. */
    fun counts(prefix: String): Map<String, Int> {
        val now = Instant.now()
        return rooms.filterKeys { it.startsWith(prefix) }.mapValues { (_, room) -> room.members.values.count { Duration.between(it.seen, now) < GONE } }.filterValues { it > 0 }
    }

    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT1M")
    fun forgetIdle() {
        val now = Instant.now()
        for (room in rooms.values) room.members.values.removeIf { Duration.between(it.seen, now) > GONE }
        rooms.entries.removeIf { it.value.members.isEmpty() && Duration.between(it.value.touched, now) > EMPTY }
    }

    companion object {
        val ROOM = Regex("^(cove|ashen):[a-z0-9_:-]{1,48}$")
        const val MAX_STATE = 4000
        const val MAX_EVENTS = 12
        const val MAX_EVENT = 600
        const val MAX_MEMBERS = 32
        const val MAX_ROOMS = 4000
        const val KEPT_EVENTS = 240
        val GONE: Duration = Duration.ofSeconds(8)
        val EMPTY: Duration = Duration.ofMinutes(2)
    }
}

// ── What is kept: a village, a hunter, notes on a board ──────────────────────

data class WorldSave(val data: String)
data class WorldSaveView(val name: String, val data: String, val updatedAt: OffsetDateTime)

/** A player's place in the list: their name, when they last saved, and where they are now if online (a room's key). */
data class WorldPlace(val name: String, val updatedAt: OffsetDateTime, val room: String?)

data class WorldPlaces(val places: List<WorldPlace>, val rooms: Map<String, Int>)

data class WorldNoteRequest(val text: String)
data class WorldNote(val id: UUID, val author: String, val text: String, val createdAt: OffsetDateTime)

@Service
class WorldSaves(private val dsl: DSLContext, private val userStore: UserStore, private val rooms: WorldRooms) {
    private val names = ConcurrentHashMap<UUID, String>()

    /** The reader's name, looked up once. */
    fun nameOf(userId: UUID): String = names[userId] ?: userStore.requiredUser(userId).username.also { names[userId] = it }

    @Transactional(readOnly = true)
    fun mine(userId: UUID, game: String): WorldSaveView? {
        game(game)
        return dsl.selectFrom(WORLD_SAVES).where(WORLD_SAVES.USER_ID.eq(userId), WORLD_SAVES.GAME.eq(game)).fetchOne()
            ?.let { WorldSaveView(nameOf(userId), it.saveData!!, it.updatedAt!!) }
    }

    @Transactional
    fun keep(userId: UUID, game: String, data: String): OffsetDateTime {
        game(game)
        userStore.requiredUser(userId)
        require(data.length <= MAX_SAVE) { "A save is at most 200000 characters." }
        require(data.startsWith("{")) { "A save is a JSON object." }
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        dsl.insertInto(WORLD_SAVES)
            .set(WORLD_SAVES.USER_ID, userId)
            .set(WORLD_SAVES.GAME, game)
            .set(WORLD_SAVES.SAVE_DATA, data)
            .set(WORLD_SAVES.UPDATED_AT, now)
            .onConflict(WORLD_SAVES.USER_ID, WORLD_SAVES.GAME)
            .doUpdate()
            .set(WORLD_SAVES.SAVE_DATA, DSL.excluded(WORLD_SAVES.SAVE_DATA))
            .set(WORLD_SAVES.UPDATED_AT, DSL.excluded(WORLD_SAVES.UPDATED_AT))
            .execute()
        return now
    }

    /** Someone's save by their name, to visit. */
    @Transactional(readOnly = true)
    fun of(game: String, name: String): WorldSaveView? {
        game(game)
        val owner = userStore.findByUsername(name) ?: return null
        return dsl.selectFrom(WORLD_SAVES).where(WORLD_SAVES.USER_ID.eq(owner.id), WORLD_SAVES.GAME.eq(game)).fetchOne()
            ?.let { WorldSaveView(owner.username, it.saveData!!, it.updatedAt!!) }
    }

    /** The players with a save: those online first, then the latest; or those whose name holds [query]. */
    @Transactional(readOnly = true)
    fun places(userId: UUID, game: String, query: String?): WorldPlaces {
        game(game)
        val where = rooms.whereabouts()
        val search = query?.trim()?.takeIf { it.isNotEmpty() }?.take(40)
        val rows = dsl.select(USERS.USERNAME, WORLD_SAVES.UPDATED_AT).from(WORLD_SAVES).join(USERS).on(USERS.ID.eq(WORLD_SAVES.USER_ID))
            .where(WORLD_SAVES.GAME.eq(game), WORLD_SAVES.USER_ID.ne(userId))
            .and(if (search != null) USERS.USERNAME.containsIgnoreCase(search) else DSL.noCondition())
            .orderBy(WORLD_SAVES.UPDATED_AT.desc()).limit(LISTED).fetch()
        val places = rows.map { WorldPlace(it.value1()!!, it.value2()!!, where[it.value1()!!.lowercase()]?.takeIf { room -> room.startsWith("$game:") }) }
            .sortedWith(compareBy({ it.room == null }, { -it.updatedAt.toEpochSecond() }))
        return WorldPlaces(places, rooms.counts("$game:"))
    }

    @Transactional
    fun note(userId: UUID, game: String, ownerName: String, text: String): WorldNote {
        game(game)
        val author = userStore.requiredUser(userId)
        val clean = text.trim()
        require(clean.isNotEmpty() && clean.length <= MAX_NOTE) { "A note is 1 to 200 characters." }
        val owner = userStore.findByUsername(ownerName) ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "There is no player of that name.")
        val lately = dsl.selectCount().from(WORLD_NOTES)
            .where(WORLD_NOTES.AUTHOR_ID.eq(userId), WORLD_NOTES.CREATED_AT.gt(OffsetDateTime.now(ZoneOffset.UTC).minusHours(1))).fetchSingle().value1()
        require(lately < NOTES_PER_HOUR) { "Only 20 notes an hour." }
        val id = UUID.randomUUID()
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        dsl.insertInto(WORLD_NOTES)
            .set(WORLD_NOTES.ID, id).set(WORLD_NOTES.GAME, game).set(WORLD_NOTES.OWNER_ID, owner.id).set(WORLD_NOTES.AUTHOR_ID, userId)
            .set(WORLD_NOTES.NOTE, clean).set(WORLD_NOTES.CREATED_AT, now).execute()
        // A board holds the latest notes; older ones fall off.
        val keep = dsl.select(WORLD_NOTES.ID).from(WORLD_NOTES).where(WORLD_NOTES.OWNER_ID.eq(owner.id), WORLD_NOTES.GAME.eq(game))
            .orderBy(WORLD_NOTES.CREATED_AT.desc()).limit(KEPT_NOTES).fetch(WORLD_NOTES.ID)
        dsl.deleteFrom(WORLD_NOTES).where(WORLD_NOTES.OWNER_ID.eq(owner.id), WORLD_NOTES.GAME.eq(game), WORLD_NOTES.ID.notIn(keep)).execute()
        return WorldNote(id, author.username, clean, now)
    }

    /** The notes on [ownerName]'s board, or the reader's own. */
    @Transactional(readOnly = true)
    fun notes(userId: UUID, game: String, ownerName: String?): List<WorldNote> {
        game(game)
        val ownerId = if (ownerName == null) userId else userStore.findByUsername(ownerName)?.id ?: return emptyList()
        return dsl.select(WORLD_NOTES.ID, USERS.USERNAME, WORLD_NOTES.NOTE, WORLD_NOTES.CREATED_AT).from(WORLD_NOTES)
            .join(USERS).on(USERS.ID.eq(WORLD_NOTES.AUTHOR_ID))
            .where(WORLD_NOTES.OWNER_ID.eq(ownerId), WORLD_NOTES.GAME.eq(game))
            .orderBy(WORLD_NOTES.CREATED_AT.desc()).limit(KEPT_NOTES)
            .fetch { WorldNote(it.value1()!!, it.value2()!!, it.value3()!!, it.value4()!!) }
    }

    /** Takes a note off: the board's owner or its author may. */
    @Transactional
    fun dropNote(userId: UUID, id: UUID) {
        dsl.deleteFrom(WORLD_NOTES).where(WORLD_NOTES.ID.eq(id), WORLD_NOTES.OWNER_ID.eq(userId).or(WORLD_NOTES.AUTHOR_ID.eq(userId))).execute()
    }

    private fun game(game: String) = require(game in GAMES) { "There is no such world." }

    companion object {
        val GAMES = setOf("cove", "ashen")
        const val MAX_SAVE = 200_000
        const val MAX_NOTE = 200
        const val NOTES_PER_HOUR = 20
        const val KEPT_NOTES = 30
        const val LISTED = 60
    }
}

@RestController
@RequestMapping("/api/worlds")
class WorldController(private val saves: WorldSaves, private val rooms: WorldRooms) {
    @GetMapping("/{game}/save")
    fun mine(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String): ResponseEntity<WorldSaveView> =
        saves.mine(jwt.userId(), game)?.let { ResponseEntity.ok(it) } ?: ResponseEntity.noContent().build()

    @PutMapping("/{game}/save")
    fun keep(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String, @RequestBody request: WorldSave) =
        mapOf("updatedAt" to saves.keep(jwt.userId(), game, request.data))

    @GetMapping("/{game}/places")
    fun places(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String, @RequestParam(required = false) query: String?) =
        saves.places(jwt.userId(), game, query)

    @GetMapping("/{game}/saves/{name}")
    fun of(@PathVariable game: String, @PathVariable name: String): ResponseEntity<WorldSaveView> =
        saves.of(game, name)?.let { ResponseEntity.ok(it) } ?: ResponseEntity.notFound().build()

    @GetMapping("/{game}/notes")
    fun notes(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String, @RequestParam(required = false) owner: String?) =
        saves.notes(jwt.userId(), game, owner)

    @PostMapping("/{game}/notes/{owner}")
    fun note(@AuthenticationPrincipal jwt: Jwt, @PathVariable game: String, @PathVariable owner: String, @RequestBody request: WorldNoteRequest) =
        saves.note(jwt.userId(), game, owner, request.text)

    @DeleteMapping("/notes/{id}")
    fun dropNote(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): ResponseEntity<Unit> {
        saves.dropNote(jwt.userId(), id)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/live/{room}")
    fun sync(@AuthenticationPrincipal jwt: Jwt, @PathVariable room: String, @RequestBody request: LiveSync): LiveRoom {
        val userId = jwt.userId()
        return rooms.sync(userId, saves.nameOf(userId), room, request)
    }

    @PostMapping("/live/leave")
    fun leave(@AuthenticationPrincipal jwt: Jwt): ResponseEntity<Unit> {
        rooms.leave(jwt.userId())
        return ResponseEntity.noContent().build()
    }
}
