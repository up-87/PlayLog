package it.pieper.playlog

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class PlayLogApplication

fun main(args: Array<String>) {
    runApplication<PlayLogApplication>(*args)
}
