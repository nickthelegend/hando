FROM fhish-diana:local
USER root
WORKDIR /srv/buyer
COPY package.json ./
COPY scripts ./scripts
COPY agent ./agent
COPY live ./live
COPY web ./web
RUN mkdir vendor && ln -s /repo vendor/fhish && npm run link
USER node
CMD ["node","live/server.mjs"]
