FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -B -ntp dependency:go-offline
COPY src ./src
RUN mvn -B -ntp package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/security-asset-api-0.0.1-SNAPSHOT.jar app.jar
USER 10001
EXPOSE 5000
ENTRYPOINT ["java", "-jar", "app.jar"]
