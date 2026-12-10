package it.pieper.playlog.games

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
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
import java.security.SecureRandom
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * Room codes for the card table: while online, a host's phone leaves its pairing offer here under a
 * four-letter code and a player's phone leaves its answer, so neither has to show or copy a code.
 * Only these two short codes pass through, never the game: the phones talk to each other directly
 * once paired. Rooms are kept in memory alone and are gone after half an hour without use.
 */
@Component
class CardRooms {
    private class Room(val secret: String, @Volatile var offer: String) {
        @Volatile var version = 0
        @Volatile var answer: String? = null
        /** Whether the offer of [version] has its answer, taken by the host or not: one player per offer. */
        @Volatile var answered = false
        @Volatile var touched: Instant = Instant.now()
    }

    private val rooms = ConcurrentHashMap<String, Room>()
    private val random = SecureRandom()

    fun open(offer: String): Pair<String, String> {
        check(offer)
        if (rooms.size >= MAX_ROOMS) throw ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Too many rooms are open.")
        val secret = token(24, SECRET_LETTERS)
        repeat(50) {
            val code = token(4, CODE_LETTERS)
            if (rooms.putIfAbsent(code, Room(secret, offer)) == null) return code to secret
        }
        throw ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "No room code is free.")
    }

    fun renew(code: String, secret: String, offer: String) {
        check(offer)
        val room = owned(code, secret)
        synchronized(room) {
            room.offer = offer
            room.version++
            room.answer = null
            room.answered = false
            room.touched = Instant.now()
        }
    }

    fun offer(code: String): Pair<String, Int>? = rooms[code]?.let { synchronized(it) { it.touched = Instant.now(); it.offer to it.version } }

    /** Leaves an answer to the offer of [version]; false when that offer was answered already or replaced. */
    fun answer(code: String, version: Int, answer: String): Boolean {
        check(answer)
        val room = rooms[code] ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)
        synchronized(room) {
            if (room.version != version || room.answered) return false
            room.answer = answer
            room.answered = true
            room.touched = Instant.now()
            return true
        }
    }

    fun takeAnswer(code: String, secret: String): String? {
        val room = owned(code, secret)
        synchronized(room) {
            room.touched = Instant.now()
            return room.answer.also { if (it != null) room.answer = null }
        }
    }

    fun close(code: String, secret: String) {
        owned(code, secret)
        rooms.remove(code)
    }

    @Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT5M")
    fun forgetIdle() {
        val before = Instant.now().minus(IDLE)
        rooms.entries.removeIf { it.value.touched.isBefore(before) }
    }

    private fun owned(code: String, secret: String): Room {
        val room = rooms[code] ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)
        if (room.secret != secret) throw ResponseStatusException(HttpStatus.FORBIDDEN)
        return room
    }

    private fun check(code: String) {
        require(code.length in 1..MAX_CODE && CODE_TEXT.matches(code)) { "A pairing code is a short text of letters, digits and -+$." }
    }

    private fun token(length: Int, letters: String) = String(CharArray(length) { letters[random.nextInt(letters.length)] })

    companion object {
        const val MAX_ROOMS = 5000
        const val MAX_CODE = 2000
        val IDLE: Duration = Duration.ofMinutes(30)
        private const val CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"
        private const val SECRET_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
        private val CODE_TEXT = Regex("^[A-Za-z0-9+\\-$]+$")
    }
}

data class RoomOffer(val offer: String)
data class RoomRenewal(val secret: String, val offer: String)
data class RoomAnswer(val version: Int, val answer: String)

@RestController
@RequestMapping("/public/cards/rooms")
class CardRoomController(private val rooms: CardRooms) {
    @GetMapping("/status")
    fun status() = mapOf("ok" to true)

    @PostMapping
    fun open(@RequestBody request: RoomOffer): Map<String, String> {
        val (code, secret) = rooms.open(request.offer)
        return mapOf("code" to code, "secret" to secret)
    }

    @PutMapping("/{code}")
    fun renew(@PathVariable code: String, @RequestBody request: RoomRenewal): Map<String, Boolean> {
        rooms.renew(code, request.secret, request.offer)
        return mapOf("ok" to true)
    }

    @GetMapping("/{code}")
    fun offer(@PathVariable code: String): ResponseEntity<Map<String, Any>> =
        rooms.offer(code.uppercase())?.let { (offer, version) -> ResponseEntity.ok(mapOf("offer" to offer, "version" to version)) }
            ?: ResponseEntity.notFound().build()

    @PostMapping("/{code}/answer")
    fun answer(@PathVariable code: String, @RequestBody request: RoomAnswer): ResponseEntity<Map<String, Boolean>> =
        if (rooms.answer(code.uppercase(), request.version, request.answer)) ResponseEntity.ok(mapOf("ok" to true))
        else ResponseEntity.status(HttpStatus.CONFLICT).body(mapOf("ok" to false))

    @GetMapping("/{code}/answer")
    fun takeAnswer(@PathVariable code: String, @RequestParam secret: String): ResponseEntity<Map<String, String>> =
        rooms.takeAnswer(code, secret)?.let { ResponseEntity.ok(mapOf("answer" to it)) } ?: ResponseEntity.noContent().build()

    @DeleteMapping("/{code}")
    fun close(@PathVariable code: String, @RequestParam secret: String): ResponseEntity<Unit> {
        rooms.close(code, secret)
        return ResponseEntity.noContent().build()
    }
}
