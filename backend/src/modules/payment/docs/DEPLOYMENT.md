# MonCash Payment Module - Deployment Guide

## Pre-Deployment Checklist

Before deploying to production, complete these items:

### Code & Testing
- [ ] All unit tests passing: `npm test`
- [ ] Integration tests passing: `npm test -- integration`
- [ ] Code coverage >80%: `npm test -- --coverage`
- [ ] TypeScript compilation successful: `npm run build`
- [ ] No security vulnerabilities: `npm audit`
- [ ] Code review completed
- [ ] No hardcoded credentials in code

### Configuration
- [ ] Production MonCash credentials obtained from MonCash
- [ ] Encryption key generated (32+ random characters)
- [ ] Environment variables configured (see below)
- [ ] HTTPS enabled on all endpoints
- [ ] CORS properly configured for your domain
- [ ] Rate limiting configured on API endpoints

### Database
- [ ] Backup strategy in place
- [ ] RLS policies verified on production database
- [ ] Migrations tested on staging database
- [ ] Encryption key matches across all instances
- [ ] Database logs configured with rotation
- [ ] Automated backups enabled (daily minimum)

### Infrastructure
- [ ] Load balancer configured
- [ ] SSL/TLS certificates installed
- [ ] Monitoring and alerting configured
- [ ] Logging aggregation set up (ELK, CloudWatch, etc.)
- [ ] Secrets manager configured (AWS Secrets Manager, HashiCorp Vault, etc.)
- [ ] Firewall rules updated to allow MonCash webhooks

### Documentation
- [ ] Runbooks created for common operations
- [ ] Incident response plan documented
- [ ] Rollback procedure documented
- [ ] Team trained on deployment process
- [ ] Emergency contacts documented

---

## Environment Variables Setup

### Production Environment Configuration

Create a `.env.production` file (never commit to version control):

```bash
# Node Environment
NODE_ENV=production

# Server Configuration
MEDUSA_SERVER_HOST=0.0.0.0
MEDUSA_SERVER_PORT=3000
MEDUSA_ADMIN_CORS_STORE_URL=https://your-store.com
MEDUSA_ADMIN_CORS_AUTH_URL=https://your-admin.com

# Database (use managed database service)
DATABASE_URL=postgresql://prod_user:strong_password@prod-db.example.com:5432/medusa_production
DATABASE_POOL_SIZE=20
DATABASE_SSL=true

# MonCash Production Credentials
MONCASH_CLIENT_ID=app_production_xyz789
MONCASH_CLIENT_SECRET=sk_production_secretkey123456789xyz
MONCASH_ENV=production
MONCASH_REDIRECT_URL=https://your-domain.com/payment/callback

# Encryption (use secrets manager)
PAYMENT_ENCRYPTION_KEY=your-secure-32-character-encryption-key

# Redis (for caching and queues)
REDIS_URL=redis://redis.example.com:6379
REDIS_DB=0

# Logging
LOG_LEVEL=info
LOG_FORMAT=json

# Security
SESSION_SECRET=your-secure-session-secret-min-32-chars
JWT_SECRET=your-secure-jwt-secret-min-32-chars

# Webhooks
WEBHOOK_TIMEOUT_MS=30000
WEBHOOK_RETRY_MAX=3
WEBHOOK_RETRY_DELAY_MS=5000
```

### Using AWS Secrets Manager

```bash
# Store secrets in AWS Secrets Manager
aws secretsmanager create-secret \
  --name medusa/payment/encryption-key \
  --secret-string "your-secure-32-character-key"

# Retrieve in application:
const AWS = require('aws-sdk')
const secretsManager = new AWS.SecretsManager()

const getEncryptionKey = async () => {
  const secret = await secretsManager.getSecretValue({
    SecretId: 'medusa/payment/encryption-key'
  }).promise()
  return secret.SecretString
}
```

### Using HashiCorp Vault

```bash
# Store secret in Vault
vault kv put secret/medusa/payment \
  encryption_key="your-secure-32-character-key" \
  moncash_client_id="app_production_..." \
  moncash_client_secret="sk_production_..."

# Retrieve in application:
const vault = require('node-vault')({ endpoint: 'http://vault.example.com' })

const getSecrets = async () => {
  const secret = await vault.read('secret/medusa/payment')
  return secret.data.data
}
```

---

## Database Migration & Deployment

### Pre-Migration Backup

```bash
# Backup production database (minimum 2 copies)
pg_dump postgresql://prod_user:password@prod-db.example.com:5432/medusa > backup_$(date +%Y%m%d_%H%M%S).sql

# Or using AWS RDS:
aws rds create-db-snapshot \
  --db-instance-identifier medusa-prod \
  --db-snapshot-identifier medusa-prod-backup-$(date +%Y%m%d)

# Verify backup
pg_restore -l backup_20260208_120000.sql | head -50
```

### Run Migrations

```bash
# Option 1: MedusaJS CLI
medusa migrations run

# Option 2: Direct npm command
npm run db:migrate

# Option 3: Docker container
docker run --rm \
  -e DATABASE_URL="postgresql://..." \
  medusa:latest \
  npm run db:migrate

# Verify migrations
psql $DATABASE_URL << EOF
SELECT version, installed_on FROM schema_migrations ORDER BY installed_on DESC LIMIT 5;
EOF
```

### Verify Payment Module

```bash
# Check pgcrypto extension
psql $DATABASE_URL -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"

# Verify payment tables
psql $DATABASE_URL -c "\dt payment_*"

# Verify RLS policies
psql $DATABASE_URL << EOF
SELECT schemaname, tablename, policyname
FROM pg_policies
WHERE tablename = 'payment_transactions'
ORDER BY tablename;
EOF

# Expected output (4 policies):
# - SELECT policy
# - INSERT policy
# - UPDATE policy
# - DELETE policy
```

### Rollback Plan

If migration fails, use the backup:

```bash
# Stop application
docker stop medusa-app

# Restore from backup
pg_restore -d medusa backup_20260208_120000.sql

# Restart application
docker start medusa-app

# Verify
curl https://your-domain.com/health
```

---

## Docker Deployment

### Build Docker Image

```dockerfile
# Dockerfile
FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application code
COPY . .

# Build TypeScript
RUN npm run build

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {if(r.statusCode !== 200) throw new Error(r.statusCode)})"

# Start application
CMD ["npm", "start"]
```

### Build and Push to Registry

```bash
# Build image
docker build -t medusa:1.0.0 .

# Tag for registry (e.g., AWS ECR)
docker tag medusa:1.0.0 123456789.dkr.ecr.us-east-1.amazonaws.com/medusa:1.0.0

# Push to registry
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin 123456789.dkr.ecr.us-east-1.amazonaws.com
docker push 123456789.dkr.ecr.us-east-1.amazonaws.com/medusa:1.0.0
```

### Deploy to Kubernetes

```yaml
# deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: medusa-payment
  namespace: production
spec:
  replicas: 3
  selector:
    matchLabels:
      app: medusa-payment
  template:
    metadata:
      labels:
        app: medusa-payment
    spec:
      containers:
      - name: medusa
        image: 123456789.dkr.ecr.us-east-1.amazonaws.com/medusa:1.0.0
        ports:
        - containerPort: 3000
          name: http
        env:
        - name: NODE_ENV
          value: "production"
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: medusa-secrets
              key: database-url
        - name: PAYMENT_ENCRYPTION_KEY
          valueFrom:
            secretKeyRef:
              name: medusa-secrets
              key: encryption-key
        - name: MONCASH_CLIENT_ID
          valueFrom:
            secretKeyRef:
              name: medusa-secrets
              key: moncash-client-id
        - name: MONCASH_CLIENT_SECRET
          valueFrom:
            secretKeyRef:
              name: medusa-secrets
              key: moncash-client-secret
        livenessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
        resources:
          requests:
            memory: "512Mi"
            cpu: "500m"
          limits:
            memory: "1Gi"
            cpu: "1000m"
      imagePullSecrets:
      - name: ecr-secret
---
apiVersion: v1
kind: Service
metadata:
  name: medusa-payment
  namespace: production
spec:
  selector:
    app: medusa-payment
  ports:
  - port: 3000
    targetPort: 3000
    protocol: TCP
  type: LoadBalancer
```

Deploy:

```bash
# Create secrets
kubectl create secret generic medusa-secrets \
  --from-literal=database-url=$DATABASE_URL \
  --from-literal=encryption-key=$PAYMENT_ENCRYPTION_KEY \
  --from-literal=moncash-client-id=$MONCASH_CLIENT_ID \
  --from-literal=moncash-client-secret=$MONCASH_CLIENT_SECRET \
  -n production

# Deploy
kubectl apply -f deployment.yaml

# Monitor
kubectl logs -f deployment/medusa-payment -n production
```

---

## AWS Lambda/Serverless Deployment

### Prepare for Serverless

```yaml
# serverless.yml
service: medusa-payment

provider:
  name: aws
  region: us-east-1
  runtime: nodejs18.x
  environment:
    NODE_ENV: production
    DATABASE_URL: ${ssm:/medusa/database-url}
    PAYMENT_ENCRYPTION_KEY: ${ssm:/medusa/encryption-key}
    MONCASH_CLIENT_ID: ${ssm:/medusa/moncash-client-id}
    MONCASH_CLIENT_SECRET: ${ssm:/medusa/moncash-client-secret}

functions:
  api:
    handler: dist/handler.handler
    events:
      - http:
          path: /{proxy+}
          method: ANY
          cors: true
      - http:
          path: /
          method: ANY
          cors: true
    timeout: 30
    memorySize: 1024

  webhook:
    handler: dist/webhook.handler
    events:
      - http:
          path: /payment/webhooks/{provider}
          method: POST
          cors: false
    timeout: 30
    memorySize: 512

plugins:
  - serverless-plugin-typescript
  - serverless-offline
  - serverless-dynamodb-local
```

Deploy:

```bash
serverless deploy --stage production --region us-east-1
```

---

## Blue-Green Deployment

### Strategy

Maintain two identical production environments and switch traffic between them.

```
┌─────────────────────────────────────────────┐
│              Load Balancer                  │
│  (Route 100% to Blue | Green | Both)        │
└──────────┬────────────────────┬──────────────┘
           │                    │
      ┌────▼──┐            ┌────▼──┐
      │  Blue │            │ Green │
      │  v1.0 │            │  v2.0 │
      │ Live  │            │ Idle  │
      └───────┘            └───────┘
```

### Implementation

```bash
# 1. Deploy new version to Green environment
docker run -d \
  --name medusa-green \
  -e DATABASE_URL="$DATABASE_URL" \
  -e PAYMENT_ENCRYPTION_KEY="$ENCRYPTION_KEY" \
  -p 3001:3000 \
  medusa:2.0.0

# 2. Run smoke tests on Green
curl http://localhost:3001/health
curl http://localhost:3001/admin/payment-providers

# 3. Switch 10% traffic to Green (canary deployment)
# Update load balancer:
# Blue: 90%, Green: 10%

sleep 300  # Monitor for 5 minutes

# 4. Switch remaining 90% traffic to Green
# Blue: 0%, Green: 100%

# 5. Keep Blue running for quick rollback
# If issues detected, switch back:
# Blue: 100%, Green: 0%

docker stop medusa-green
docker rm medusa-green

# 6. Update Blue to new version
docker stop medusa-blue
docker rm medusa-blue

docker run -d \
  --name medusa-blue \
  -e DATABASE_URL="$DATABASE_URL" \
  -e PAYMENT_ENCRYPTION_KEY="$ENCRYPTION_KEY" \
  -p 3000:3000 \
  medusa:2.0.0
```

---

## Monitoring & Observability

### Key Metrics to Monitor

```bash
# Application Metrics
- Request rate (requests/sec)
- Error rate (errors/sec)
- Response time (p50, p95, p99)
- Payment initiation success rate (%)
- Payment capture success rate (%)
- Webhook processing latency (ms)

# Database Metrics
- Connection pool utilization (%)
- Query execution time (p95, p99)
- Lock wait time (ms)
- Transaction abort rate (%)

# Infrastructure Metrics
- CPU utilization (%)
- Memory utilization (%)
- Disk I/O (IOPS)
- Network I/O (Mbps)
```

### CloudWatch Setup (AWS)

```typescript
import { CloudWatch } from 'aws-sdk'

const cloudwatch = new CloudWatch()

// Metric for payment success
await cloudwatch.putMetricData({
  Namespace: 'Medusa/Payment',
  MetricData: [{
    MetricName: 'PaymentInitiationSuccess',
    Value: 1,
    Unit: 'Count',
    Timestamp: new Date(),
    Dimensions: [
      { Name: 'Provider', Value: 'moncash' },
      { Name: 'Environment', Value: 'production' }
    ]
  }]
}).promise()

// Metric for webhook latency
await cloudwatch.putMetricData({
  Namespace: 'Medusa/Payment',
  MetricData: [{
    MetricName: 'WebhookProcessingLatency',
    Value: latencyMs,
    Unit: 'Milliseconds',
    Timestamp: new Date(),
    Dimensions: [{ Name: 'Provider', Value: 'moncash' }]
  }]
}).promise()
```

### Alerting Rules

```yaml
# alerts.yaml (Prometheus format)
groups:
- name: payment_alerts
  rules:
  # Alert if payment success rate drops below 95%
  - alert: PaymentSuccessRateLow
    expr: |
      (count(payment_initiation_success) / count(payment_initiation_total)) < 0.95
    for: 5m
    annotations:
      summary: "Payment success rate below 95%"
      description: "Payment success rate is {{ $value | humanizePercentage }}"

  # Alert if webhook processing takes >5s
  - alert: WebhookLatencyHigh
    expr: histogram_quantile(0.95, webhook_processing_seconds) > 5
    for: 5m
    annotations:
      summary: "Webhook processing latency high"
      description: "P95 latency is {{ $value | humanizeDuration }}"

  # Alert if database connections exceed 80%
  - alert: DatabaseConnectionPoolExhausted
    expr: db_connections_used / db_connections_max > 0.8
    for: 2m
    annotations:
      summary: "Database connection pool near capacity"
      description: "Pool utilization is {{ $value | humanizePercentage }}"
```

---

## Security Hardening

### SSL/TLS Configuration

```nginx
# nginx.conf
server {
    listen 443 ssl http2;
    server_name your-domain.com;

    # SSL certificates (use Let's Encrypt with auto-renewal)
    ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    # Modern security configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;

    # Security headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # CORS for payment endpoints only
    location /payment/webhooks/ {
        add_header Access-Control-Allow-Origin "https://moncash.ht" always;
        add_header Access-Control-Allow-Methods "POST" always;
    }

    # Reverse proxy to application
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

# Redirect HTTP to HTTPS
server {
    listen 80;
    server_name your-domain.com;
    return 301 https://$server_name$request_uri;
}
```

### Database Security

```sql
-- Create read-only role for application
CREATE ROLE medusa_app WITH LOGIN PASSWORD 'secure_password';

-- Grant minimal permissions
GRANT CONNECT ON DATABASE medusa TO medusa_app;
GRANT USAGE ON SCHEMA public TO medusa_app;

-- Grant table permissions
GRANT SELECT, INSERT, UPDATE ON payment_transactions TO medusa_app;
GRANT SELECT ON tenants TO medusa_app;

-- Prevent user from creating tables
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO medusa_app;

-- Enable RLS enforcement
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

-- Verify policies
SELECT schemaname, tablename, policyname, qual
FROM pg_policies
ORDER BY tablename;
```

### Secrets Management

```bash
# Never log sensitive values
LOG_SENSITIVE_VALUES=false

# Sanitize logs
grep -v "PAYMENT_ENCRYPTION_KEY\|MONCASH_CLIENT_SECRET" app.log

# Encrypt log files at rest
gpg --symmetric --cipher-algo AES256 app.log

# Rotate encryption keys periodically (quarterly minimum)
```

---

## Post-Deployment Verification

### Health Checks

```bash
# Application health
curl -H "Authorization: Bearer token" https://your-domain.com/health

# Payment provider status
curl -H "Authorization: Bearer token" https://your-domain.com/admin/payment-providers

# Database connectivity
curl -H "Authorization: Bearer token" https://your-domain.com/admin/database/health
```

### Functional Testing

```bash
# 1. Test payment initiation with production credentials
curl -X POST https://your-domain.com/api/orders/test-order/payment-sessions \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: test-tenant-id" \
  -d '{"provider_id": "moncash", "amount": 100, "currency_code": "HTG"}'

# 2. Verify webhook endpoint
curl -X POST https://your-domain.com/payment/webhooks/moncash \
  -H "X-MonCash-Signature: test-sig" \
  -d '{"transactionId":"test","status":"completed"}'

# Expected response: 200 OK

# 3. Verify tenant isolation
# Request from tenant A should not access tenant B's transactions
```

### Load Testing

```bash
# Using Apache Bench
ab -n 1000 -c 10 https://your-domain.com/health

# Using wrk (more advanced)
wrk -t4 -c100 -d30s https://your-domain.com/api/payments

# Expected results:
# - <500ms response time (p95)
# - <1% error rate
# - >100 requests/second capacity
```

---

## Incident Response

### Payment Processing Failure

**Symptoms:**
- Payment initiation returning errors
- Webhooks not being received

**Response:**
```bash
# 1. Check service status
curl https://your-domain.com/health
curl https://status.moncash.ht

# 2. Review logs
tail -f logs/payment.log
tail -f logs/webhooks.log

# 3. Check database connectivity
psql $DATABASE_URL -c "SELECT 1"

# 4. If MonCash API is down:
# - Put application in maintenance mode
# - Queue payments for retry after MonCash recovers
# - Notify customers

# 5. After recovery:
# - Process queued payments
# - Verify webhook backlog processed
# - Run full test suite
```

### Encryption Key Compromise

**Response:**
```bash
# 1. IMMEDIATELY:
# - Revoke old encryption key
# - Rotate all credentials in MonCash dashboard

# 2. Generate new encryption key
NEW_KEY=$(openssl rand -base64 32)

# 3. Re-encrypt all tenant credentials with new key
# - For each tenant with MonCash config:
#   a. Request new credentials from MonCash
#   b. Save with new encryption key
#   c. Verify decryption works

# 4. Update .env with new key
# - All application instances
# - All environment (prod, staging, etc.)
# - Secrets manager

# 5. Restart all application instances
# 6. Audit all credential accesses (logs)
# 7. Notify security team
```

### Database Issues

**Response:**
```bash
# 1. Check database status
psql $DATABASE_URL << EOF
SELECT datname, numbackends FROM pg_stat_database;
SELECT * FROM pg_stat_activity WHERE state != 'idle';
EOF

# 2. If RLS policies prevent queries:
# - Verify X-Tenant-Id header is set
# - Check RLS policies are correct
# - Test with known good request

# 3. If database is locked:
# - Identify blocking queries
# - Terminate long-running queries
# - Restart database if necessary

# 4. If corruption detected:
# - Restore from backup
# - Run integrity checks
# - Verify payment data consistency
```

---

## Rollback Procedure

If issues occur after deployment:

```bash
# 1. Identify previous stable version
git log --oneline | head -10
git tag -l | sort -V | tail -5

# 2. Revert to previous version
git checkout v1.0.0
npm install
npm run build

# 3. Restore database from backup (if schema changed)
pg_restore -d medusa backup_20260207_180000.sql

# 4. Restart application
docker stop medusa-app
docker run -d ... medusa:1.0.0

# 5. Verify rollback
curl https://your-domain.com/health
npm test  # Run tests

# 6. Post-mortem
# - Document what went wrong
# - Fix issue in new branch
# - Test thoroughly before next deployment
```

---

## Maintenance Tasks

### Weekly
- [ ] Review error logs for patterns
- [ ] Check MonCash API status
- [ ] Monitor payment success metrics
- [ ] Verify backups completed

### Monthly
- [ ] Review payment processing performance
- [ ] Analyze webhook latency
- [ ] Update security patches
- [ ] Rotate logs

### Quarterly
- [ ] Rotate encryption keys
- [ ] Update MonCash credentials (new OAuth refresh)
- [ ] Security audit
- [ ] Disaster recovery drill (restore from backup)

### Annually
- [ ] Full security assessment
- [ ] Capacity planning review
- [ ] Architecture review
- [ ] Vendor assessments (MonCash, cloud provider)

---

## Deployment Checklist

Before marking deployment complete:

- [ ] All health checks passing
- [ ] Payment initiation working end-to-end
- [ ] Webhook processing working
- [ ] Credentials encrypted and decryptable
- [ ] Tenant isolation verified
- [ ] Load tests passing
- [ ] Logs are clean (no errors)
- [ ] Monitoring/alerting active
- [ ] Team notified of deployment
- [ ] Runbook updated with new version
- [ ] Incident response team briefed

---

**Last Updated:** 2026-02-08
**Version:** 1.0.0
