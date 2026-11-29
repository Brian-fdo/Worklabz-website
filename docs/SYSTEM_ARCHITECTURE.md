# WorkLabs Platform - System Architecture Specification

> **Document Version:** 1.0.0  
> **System Name:** WorkLabs Autonomous Operations Platform Architecture  
> **Last Updated:** July 30, 2026  

---

## 1. Architectural Overview

The WorkLabs platform is built on a **decoupled, event-driven multi-agent architecture** comprising four distinct layers:

1. **Presentation & Application Layer** (Vite + React + TypeScript web portals).
2. **Autonomous Agent & Microservices Layer** (Node.js microservices running specialized AI pipelines).
3. **Integration & API Bridge Layer** (Zoho OAuth2 Token Manager & Schema Validator).
4. **External Services & LLM Provider Infrastructure** (Zoho Suite, OpenAI, Anthropic, Perplexity, Slack, SMTP).

---

## 2. High-Level Architecture Diagram

```mermaid
graph TB
    subgraph Layer 1: Presentation & Client Portals
        W1[worklabs-website<br/>React + TS + Vite]
        W2[client-dashboard<br/>React + TS + Vite]
    end

    subgraph Layer 2: Autonomous Agent Microservices
        A1[leadguard-ai<br/>Lead Qualification]
        A2[resolution-ai<br/>Customer Support]
        A3[seo-agent<br/>Multi-LLM Content]
        A4[sales-funnel<br/>Drip Sequencer]
        A5[notification-service<br/>Slack & Email Alerting]
    end

    subgraph Layer 3: Integration & Security Bridge
        ZB[zoho-bridge<br/>OAuth Cache & Schema Validator]
    end

    subgraph Layer 4: External Cloud Services & LLM Providers
        LLM1[OpenAI API<br/>gpt-4o / o1-mini]
        LLM2[Anthropic API<br/>Claude 3.5 Sonnet]
        LLM3[Perplexity API<br/>Sonar Pro Search]
        ZCRM[Zoho CRM API]
        ZMAIL[Zoho Mail API]
        SLACK[Slack Webhooks]
        SMTP[Email Gateway]
    end

    %% Client Interactions
    W1 -->|Reads Published Blogs| A3
    W1 -->|Audit & Book Submissions| A1
    W2 -->|Telemetry Monitoring| ZB

    %% Agent Interactions
    A1 -->|Fetch Unread Emails| ZB
    A1 -->|Qualify Prompt| LLM1
    A1 -->|Sync Leads| ZB
    A1 -->|Trigger Alerts| A5
    A1 -->|Enroll Leads| A4

    A2 -->|Classify & Respond| LLM1
    A2 -->|Escalation Alert| A5

    A3 -->|Outline & Blueprint| LLM1
    A3 -->|Live Web Research| LLM3
    A3 -->|Long-form Copywriting| LLM2

    A4 -->|Send Sequence Emails| A5

    %% Bridge & External
    ZB -->|OAuth Auth & Refresh| ZMAIL
    ZB -->|CRM Leads Module REST| ZCRM
    A5 -->|Post Messages| SLACK
    A5 -->|Send Mail| SMTP
```

---

## 3. Subsystem Breakdown

### 3.1 WorkLabs Enterprise Website (`worklabs-website`)
- **Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React.
- **Key Modules:**
  - `Home.tsx` / `Services.tsx` / `Solutions.tsx`: Enterprise landing pages.
  - `Audit.tsx`: Interactive operational maturity audit generator.
  - `Book.tsx`: Strategy call scheduler with calendar slot integration.
  - `Insights.tsx` / `InsightPost.tsx`: Dynamic markdown blog post renderer.
  - `ArchitectureMap.tsx`: Interactive system architecture visualizer.

### 3.2 Client Performance Dashboard (`client-dashboard`)
- **Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, Recharts / Lucide React.
- **Purpose:** Gives enterprise clients live observability into AI agent qualification scores, resolution rates, CRM sync status, and conversion funnels.

### 3.3 Autonomous Microservices Ecosystem (`services/`)

#### 1. `leadguard-ai`
- **Role:** Autonomous inbound lead ingestion and AI qualification.
- **Core Loop:** In `index.js`, polls Zoho Mail inbox every $N$ seconds, executes `qualifyLead` logic in `qualifier.js`, verifies CRM layout in `schema.js`, updates Zoho CRM via `syncer.js`, dispatches Slack alerts, and triggers `sales-funnel`.

#### 2. `resolution-ai`
- **Role:** Automated customer query classification and response generation.
- **Modules:** `classifier.js` (categorizes inbound inquiries), `responder.js` (generates knowledge-grounded responses using `knowledge-base.json`), `test-resolution.js` (test suite).

#### 3. `seo-agent`
- **Role:** Multi-agent autonomous SEO research, planning, writing, and publishing.
- **Pipeline Architecture:**
  - **Phase 1 (Outline):** OpenAI `gpt-4o` generates initial outline from `clusters.json`.
  - **Phase 2 (Research):** Perplexity `sonar-pro` scours live web for facts, stats, and authoritative URLs.
  - **Phase 3 (Blueprint):** OpenAI `gpt-4o` synthesizes research into master copywriting blueprint.
  - **Phase 4 (Writing):** Claude 3.5 Sonnet drafts 2000+ word markdown post.
  - **Phase 5 (Internal Linking):** OpenAI `gpt-4o` injects internal links referencing past posts in `index.json`.
  - **Phase 6 (Commit):** Saves markdown directly into `worklabs-website/src/content/blogs/`.

#### 4. `zoho-bridge`
- **Role:** Centralized OAuth token state manager and schema validation layer for Zoho API ecosystem.
- **Modules:** `auth.js` (manages grant tokens, access tokens, refresh tokens with local `.token_cache.json`), `crm.js` (CRM API queries), `mail.js` (Zoho Mail REST API), `schema.js` (checks/ensures required custom fields exist in Leads module).

#### 5. `sales-funnel`
- **Role:** Lead nurture drip campaign manager.
- **Modules:** `scheduler.js`, `sequences.js` (defines timing rules: Day 0 intro, Day 2 case study, Day 5 booking call).

#### 6. `notification-service`
- **Role:** Multi-channel alerting pipeline.
- **Modules:** `slack.js` (posts formatted rich blocks to Slack webhooks), `email.js` (SMTP transactional mailer).

---

## 4. Data Schemas & Models

### 4.1 Zoho CRM Lead Module Custom Schema

```json
{
  "Module": "Leads",
  "Custom_Fields": [
    {
      "api_name": "Service_Interest",
      "data_type": "text",
      "description": "AI-detected service category requested by prospect"
    },
    {
      "api_name": "AI_Qualification_Score",
      "data_type": "integer",
      "description": "Qualification score assigned by LeadGuard AI (1-10)"
    },
    {
      "api_name": "AI_Analysis",
      "data_type": "multiline_text",
      "description": "AI analysis explanation and key lead indicators"
    }
  ]
}
```

### 4.2 Lead Qualification Object (`leadguard-ai`)

```typescript
interface QualifiedLead {
  messageId: string;
  sender: string;
  sender_name: string;
  subject: string;
  score: number; // 1 to 10 scale
  status: 'Qualified' | 'Unqualified' | 'Review Required';
  serviceInterest: string;
  aiAnalysis: string;
  recordId?: string; // Created Zoho CRM Lead ID
  matches: string[];
}
```

---

## 5. Security & Authentication Architecture

1. **OAuth 2.0 Management:**
   - Zoho Client ID and Secret stored exclusively in root environment variables (`.env`).
   - `auth.js` implements auto-refresh logic: before making API calls, token expiration timestamp in `.token_cache.json` is verified. If expired, a refresh request is issued seamlessly.
2. **Secrets Isolation:**
   - No API keys or tokens are stored in source code repository. `.gitignore` enforces exclusion of `.env` and `.token_cache.json`.
3. **Communication Security:**
   - All inter-service communications and third-party API calls utilize TLS 1.3 encryption over HTTPS.
