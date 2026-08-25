FROM denoland/deno:2.1.9 AS deno-runner

WORKDIR /app

# Cache dependencies
COPY deno.json ./
COPY src/ ./src/

# Compile check
RUN deno check src/**/*.ts

EXPOSE 8080

CMD ["run", "--allow-net", "--allow-env", "--allow-read", "--allow-write", "src/index.ts"]
