# merch: сервер и страницы в одном контейнере. Данные — в томе /app/server/data.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    MERCH_HOST=0.0.0.0 \
    MERCH_PORT=8787 \
    MERCH_TRUST_PROXY=1

WORKDIR /app
COPY index.html manifest.webmanifest sw.js icon.svg ./
COPY css ./css
COPY js ./js
COPY server/merch_server.py ./server/merch_server.py

RUN useradd --system --uid 10001 merch \
    && mkdir -p /app/server/data \
    && chown -R merch /app/server/data
USER merch

VOLUME ["/app/server/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8787/api/health', timeout=4).status == 200 else 1)"

CMD ["python", "server/merch_server.py"]
