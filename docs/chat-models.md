# Chat model rollout

In **Chatbots → Configure → Advanced**, choose a model, save and test with a representative question in both English and Italian. Changing the chat model leaves the knowledge index, embeddings, follow-up suggestions and voice settings alone.

- Luna remains the default. Terra supports custom temperature. Sol 6.2 and Astra 6.3 use low reasoning and omit temperature. Their 8,192-token budget includes reasoning.
- Existing bots keep their saved IDs. Switching away from previous versions is one-way in the picker. GPT-5.4 Nano switches to Luna for requests from 2027-04-01 UTC. The saved ID is preserved.
- Astra requires the Business plan and a tenant ID in the server-only comma-separated `ASTRA_TENANT_IDS` setting. An empty list disables it. Removing access routes that tenant's Astra answers and metering to Luna. Restoring access reactivates the saved selection.
- The model comparison uses standard input and output rates for prompts up to 272K tokens. Pricing estimates exclude tool fees, discounts and special processing tiers. Actual usage varies with reasoning and answer length.

## Checks

`npm test` exercises both chat APIs, WhatsApp, model access and usage with synthetic fixtures. It needs no production database, API key or real messaging account.

For a live comparison, run the following in a trusted environment with the deployment project's `OPENAI_API_KEY` available. This makes up to four paid requests per model. The small synthetic examples check grounding, source selection, refusal when a detail is missing, and total response time. The tool attachment check disables actual search. Only aggregate token counts, elapsed time, pass/fail and standard cost estimates are logged.

```sh
npx tsx scripts/check-chat-model-params.ts gpt-6-luna gpt-6-sol gpt-6.1-terra gpt-6.2-sol
```

Include `gpt-6.3-astra` when testing enterprise access. Check a representative set of longer conversations before moving an existing bot. If a new selection causes errors, select Luna and save. No database migration or re-indexing is required.

[OpenAI model catalog](https://developers.openai.com/api/docs/models) · [Retirement dates](https://developers.openai.com/api/docs/deprecations)
