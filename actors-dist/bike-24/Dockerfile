FROM apify/actor-node-playwright-firefox:24-1.66.1

COPY package.json ./

RUN npm --quiet set progress=false \
  && npm install aws-crt \
  && npm install --only=prod --no-optional

COPY . ./