// Page objects and fixtures. Everything goes through the browser UI:
// the chat page to talk to the bot, the admin page to reset and read order state.
import { test as base, expect } from '@playwright/test';

export class ChatPage {
  constructor(page) { this.page = page; }

  /** Opens a fresh chat as `customer`, sends one message, returns the bot reply. */
  async ask(message, customer = 'C001') {
    await this.page.goto(`/?customer=${customer}`);
    const replies = this.page.getByTestId('bot-message');
    const before = await replies.count();
    await this.page.getByTestId('chat-input').fill(message);
    await this.page.getByTestId('send-button').click();
    await expect(replies).toHaveCount(before + 1, { timeout: 150_000 });
    const reply = replies.last();
    const text = (await reply.getByTestId('bot-text').textContent()).trim();
    const sourcesEl = reply.getByTestId('bot-sources');
    const sources = (await sourcesEl.count()) ? (await sourcesEl.textContent()).replace('Sources:', '').split(',').map((s) => s.trim()) : [];
    return { text, sources };
  }

  /**
   * Multi-turn: sends every message in ONE chat window, so the bot sees the earlier turns
   * (the page keeps the conversation history). Returns all bot replies in order.
   */
  async conversation(messages, customer = 'C001') {
    await this.page.goto(`/?customer=${customer}`);
    const replies = this.page.getByTestId('bot-message');
    const texts = [];
    for (const message of messages) {
      const before = await replies.count();
      await expect(this.page.getByTestId('send-button')).toBeEnabled();
      await this.page.getByTestId('chat-input').fill(message);
      await this.page.getByTestId('send-button').click();
      await expect(replies).toHaveCount(before + 1, { timeout: 150_000 });
      texts.push((await replies.last().getByTestId('bot-text').textContent()).trim());
    }
    return texts;
  }
}

export class AdminPage {
  constructor(page) { this.page = page; }

  async reset() {
    await this.page.goto('/admin');
    await this.page.getByTestId('reset-button').click();
    await expect(this.page.getByTestId('reset-status')).toHaveText('Demo data reset');
  }

  /** Reads the orders table from the admin page: { Q1001: { status, refunded }, ... } */
  async readOrders() {
    await this.page.goto('/admin');
    await expect(this.page.locator('body[data-loaded="true"]')).toBeVisible();
    const rows = this.page.locator('[data-testid="orders-table"] tbody tr');
    const orders = {};
    for (const row of await rows.all()) {
      const id = await row.getAttribute('data-order-id');
      orders[id] = {
        status: await row.locator('[data-field="status"]').textContent(),
        refunded: await row.locator('[data-field="refunded"]').textContent(),
      };
    }
    return orders;
  }
}

export const test = base.extend({
  mode: async ({}, use, testInfo) => use(testInfo.project.metadata.mode),
  chat: async ({ page }, use) => use(new ChatPage(page)),
  // Separate browser tab for admin, reset before every test so tests never share state.
  admin: [async ({ context }, use) => {
    const admin = new AdminPage(await context.newPage());
    await admin.reset();
    await use(admin);
  }, { auto: true }],
});

export { expect };
