FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package.json .npmrc ./
RUN npm install

# Copy source
COPY . .

# Build the application
RUN npm run build

# Entrypoint handles migrations before start
COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 9000

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["npm", "run", "start"]
