FROM fhish-diana:local
USER root
WORKDIR /srv/buyer
COPY package.json ./
COPY scripts ./scripts
COPY agent ./agent
COPY live ./live
COPY web ./web
RUN mkdir vendor && ln -s /repo vendor/fhish && node scripts/link.mjs
USER node
CMD ["node","live/server.mjs"]
