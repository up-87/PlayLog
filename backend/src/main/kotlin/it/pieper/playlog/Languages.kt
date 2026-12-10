package it.pieper.playlog

import it.pieper.playlog.translations.TranslationFiles

/** The language every text has; it stands in wherever one lacks a translation. */
const val ENGLISH = "en"

/**
 * The languages PlayLog speaks, English first: those it brings and those added in the translations
 * folder, see [TranslationFiles.languages]. A text a language lacks is taken from English.
 */
fun languages(): List<String> = TranslationFiles.languages()

/** [language] when PlayLog speaks it, English otherwise. */
fun spokenLanguage(language: String?): String = language?.takeIf(languages()::contains) ?: ENGLISH
