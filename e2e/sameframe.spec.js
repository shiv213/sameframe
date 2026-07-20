import { expect, test } from "@playwright/test";

const VALID_FIVE_SECOND_MP4 = [
  "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAONbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAE4gAAQAAAQAAAAAAAAAAAAAAAAEAAAAA",
  "AAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAArh0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAAB",
  "AAAAAAAAE4gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAKAAAABaAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAA",
  "AAEAABOIAABAAAABAAAAAAIwbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAABQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRl",
  "b0hhbmRsZXIAAAAB221pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAZtzdGJsAAAAw3N0c2QA",
  "AAAAAAAAAQAAALNhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAKAAWgBIAAAASAAAAAAAAAABFUxhdmM2Mi4xMS4xMDAgbGlieDI2NAAAAAAAAAAAAAAA",
  "GP//AAAAOWF2Y0MBZAAM/+EAG2dkAAyscgRCjfkwEQAAAwABAAADAAQPFCmEYAEAB2joQ4ZLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAA",
  "BWwAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAoAACAAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAA4Y3R0cwAAAAAAAAAFAAAAAQAAQAAAAAABAAFAAAAAAAEAAIAA",
  "AAAAAwAAAAAAAAAEAAAgAAAAABxzdHNjAAAAAAAAAAEAAAABAAAACgAAAAEAAAA8c3RzegAAAAAAAAAAAAAACgAAAusAAAAQAAAADgAAAA0AAAANAAAADQAA",
  "AA0AAAANAAAADQAAAA0AAAAUc3RjbwAAAAAAAAABAAADvQAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAA",
  "LGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjIuMy4xMDAAAAAIZnJlZQAAA2xtZGF0AAACrwYF//+r3EXpvebZSLeWLNgg2SPu73gyNjQgLSBj",
  "b3JlIDE2NSByMzIyMiBiMzU2MDVhIC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyNSAtIGh0dHA6Ly93d3cudmlkZW9sYW4u",
  "b3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTE2IGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMzMgbWU9dW1oIHN1Ym1lPTEwIHBz",
  "eT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MjQgY2hyb21hX21lPTEgdHJlbGxpcz0yIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25l",
  "PTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MyBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9",
  "MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTggYl9weXJhbWlkPTIgYl9hZGFw",
  "dD0yIGJfYmlhcz0wIGRpcmVjdD0zIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MiBzY2VuZWN1dD00MCBp",
  "bnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTYwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MzIuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVw",
  "PTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAADRliIEAAv/+46v4FM5NUdDy95MCktGNPzxSXbPITNxywVQ/PquVu8GW2S0vyAMgABeQf/5BAAAADEGa",
  "CS2IJf/98QA/wAAAAApBnhCHEFv/AJSBAAAACQGeGCaIJf8BsQAAAAkBnhhGiCX/AbEAAAAJAZ4YZogl/wGxAAAACQGeGK1IJf8BsQAAAAkBnhjNSCX/AbEA",
  "AAAJAZ4Y7Ugl/wGxAAAACQGeGQ1IJf8BsQ==",
].join("");

function createVideoBuffer() {
  return Buffer.from(VALID_FIVE_SECOND_MP4, "base64");
}

async function closeContext(context) {
  await Promise.race([
    context.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 2_000)),
  ]);
}

async function joinRoom(page, { room, name }) {
  await page.goto(room ? `/${room}` : "/");
  if (!room) {
    await page.getByLabel("Room name").fill(`e2e-${Date.now()}`);
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: /Copy room link/ })).toBeVisible();
}

async function selectVideo(page, buffer, name = "sameframe-test.webm") {
  await page.locator('input[type="file"][accept="video/*"]').first().setInputFiles({
    name,
    mimeType: "video/webm",
    buffer,
  });
  await expect(page.getByText("Verified", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("SameFrame video player")).toBeVisible();
}

test("two private-room sessions verify the same local file, sync controls, reconnect, and fail over", async ({ browser }) => {
  test.setTimeout(75_000);
  const hostContext = await browser.newContext({ serviceWorkers: "block" });
  const guestContext = await browser.newContext({ serviceWorkers: "block" });
  const outsiderContext = await browser.newContext({ serviceWorkers: "block" });
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  const outsider = await outsiderContext.newPage();
  const consoleErrors = [];
  for (const page of [host, guest, outsider]) {
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));
  }

  try {
    await host.goto("/");
    await expect(host).toHaveTitle("SameFrame");
    await expect(host.getByRole("heading", { name: "What room are you joining?" })).toBeVisible();
    await host.getByRole("button", { name: "Create a private room" }).click();
    await host.getByLabel("Your name").fill("Host");
    await host.getByRole("button", { name: "Continue" }).click();
    await expect(host.getByRole("button", { name: /Copy room link/ })).toBeVisible();
    expect(host.url()).toMatch(/\/room-[a-z0-9-]+#key=[a-zA-Z0-9_-]+$/);

    const video = createVideoBuffer();
    await selectVideo(host, video, "sameframe-test.mp4");
    const sharedUrl = host.url();

    await guest.goto(sharedUrl);
    await guest.getByLabel("Your name").fill("Guest");
    await guest.getByRole("button", { name: "Continue" }).click();
    await expect(guest.getByText("sameframe-test.mp4", { exact: true })).toBeVisible();
    await selectVideo(guest, video, "sameframe-test.mp4");
    await expect(host.getByRole("button", { name: "2 people in room" })).toBeVisible();
    await expect(host.getByText("Guest joined")).toBeVisible();

    await host.getByRole("button", { name: "Play", exact: true }).click();
    await expect(guest.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(host.getByText("You played")).toBeVisible();

    await guestContext.setOffline(true);
    await expect(guest.getByText(/Reconnecting/)).toBeVisible();
    await guestContext.setOffline(false);
    await expect(guest.getByText(/Reconnecting/)).toBeHidden({ timeout: 8_000 });
    await expect(guest.getByText("Verified", { exact: true })).toBeVisible();

    const privatePathWithoutKey = new URL(sharedUrl).pathname;
    await outsider.goto(privatePathWithoutKey);
    await outsider.getByLabel("Your name").fill("Outsider");
    await outsider.getByRole("button", { name: "Continue" }).click();
    await expect(outsider.getByRole("alert")).toContainText("private room");

    await host.close();
    await expect(guest.getByText("Guest · host")).toBeVisible({ timeout: 20_000 });
    await guest.getByRole("button", { name: /\d+ (?:person|people) in room/ }).click();
    await expect(guest.getByText("Guest (you)")).toBeVisible();
    expect(consoleErrors).toEqual([]);
  } finally {
    await Promise.all([
      closeContext(hostContext),
      closeContext(guestContext),
      closeContext(outsiderContext),
    ]);
  }
});

test("captions, subtitle timing controls, privacy controls, and mobile layout remain usable", async ({ page }) => {
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await joinRoom(page, { name: "Mobile Host" });
  const video = createVideoBuffer();
  await selectVideo(page, video, "sameframe-test.mp4");

  await page.getByRole("button", { name: "Captions" }).click();
  await page.locator('input[type="file"][accept*=".srt"]').setInputFiles({
    name: "English.srt",
    mimeType: "application/x-subrip",
    buffer: Buffer.from("1\n00:00:00,000 --> 00:00:02,000\nSame frame\n"),
  });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Same frame", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Player settings" }).click();
  await page.getByRole("tab", { name: "Subtitles" }).click();
  await page.getByRole("button", { name: "+0.5s" }).click();
  await expect(page.locator(".subtitle-offset-control strong")).toHaveText("+0.5s");

  await page.reload();
  await expect(page.getByText(/Reselect the saved file/)).toBeVisible();
  await selectVideo(page, video, "sameframe-test.mp4");
  await page.getByRole("button", { name: "Captions" }).click();
  await expect(page.getByRole("button", { name: "English" })).toHaveClass(/active/);
  await page.getByRole("button", { name: "Close captions" }).click();
  await page.getByRole("button", { name: "Player settings" }).click();
  await page.getByRole("tab", { name: "Subtitles" }).click();
  await expect(page.locator(".subtitle-offset-control strong")).toHaveText("+0.5s");

  await page.getByRole("button", { name: "How SameFrame works" }).click();
  await expect(page.getByRole("dialog", { name: "How SameFrame works" })).toBeVisible();
  await page.getByRole("button", { name: "Clear saved data" }).click();
  await expect(page.getByRole("button", { name: "Cleared" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("backing out of private-room creation clears the private key", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a private room" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  const room = `public-${Date.now()}`;
  await page.getByLabel("Room name").fill(room);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Public Host");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(new RegExp(`/${room}$`));
});
