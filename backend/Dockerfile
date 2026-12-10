# syntax=docker/dockerfile:1
FROM eclipse-temurin:25-jdk-noble AS build
WORKDIR /app
COPY . .
# The pages' texts and flags, from the frontend's folder (see additional_contexts in the Compose files).
COPY --from=languages . /frontend/src/i18n
# The tests need Docker for their database; they run outside the image build. Gradle itself, the
# dependencies and the build directories stay in caches between image builds, so a change only
# compiles what it touches instead of downloading and compiling everything again. A cache is not part
# of the image, so the jar is copied out of it. The wrapper is not marked executable in the repository.
# LogLib comes from GitHub Packages with the loglib-token secret, which stays out of the image.
RUN --mount=type=secret,id=loglib-token,required=true \
    --mount=type=cache,target=/root/.gradle \
    --mount=type=cache,id=playlog-backend-build,target=/app/build,sharing=locked \
    --mount=type=cache,id=playlog-backend-gradle,target=/app/.gradle,sharing=locked \
    --mount=type=cache,id=playlog-backend-kotlin,target=/app/.kotlin,sharing=locked \
    GPR_USER=loglib GPR_KEY="$(tr -d '\r' < /run/secrets/loglib-token)" \
    sh -c "sh ./gradlew bootJar --no-daemon && cp build/libs/playlog.jar /playlog.jar"

FROM eclipse-temurin:25-jre-noble
WORKDIR /app
COPY --from=build /playlog.jar app.jar
RUN groupadd --system playlog && useradd --system --gid playlog --home /app playlog \
    && mkdir -p /app/data && chown -R playlog:playlog /app
USER playlog
EXPOSE 8080
# A JVM out of memory may go on half working; it ends instead, and Docker starts it again.
ENTRYPOINT ["java", "-XX:+ExitOnOutOfMemoryError", "-jar", "app.jar"]
