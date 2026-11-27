/**
 * Runs a hidden word the way the site itself does it (the phone's command box, the console, the hint robot): key presses made by script.
 * Typed on a real keyboard a hidden word does nothing now, so tests of what a word does must not use page.keyboard.type for it.
 */
export const sayWord = (page, word) => page.evaluate((w) => { for (const ch of w) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true })) }, word)

// Clicks the CHAOS button and walks through the opening crawl and every "are you sure" dialog.
export async function enterChaos(page) {
  await page.getByRole('button', { name: 'Enter Chaos' }).click() // the teaser button near the bottom of the page
  await page.getByRole('button', { name: 'Proceed', exact: true }).click() // the plain notice comes first
  // the OK button only appears once the crawl has run: finish it early for tests
  await page.evaluate(() => document.querySelector('.crawl-inner')?.dispatchEvent(new Event('animationend', { bubbles: true })))
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  for (let i = 0; i < 12; i++) {
    if (!(await page.locator('.gate').count())) break
    const last = /final question/i.test(await page.locator('.gate-card h2').innerText().catch(() => ''))
    // the last question swaps the colours: No is the orange one, Yes is the dark one
    await page.locator(last ? '.gate .gate-actions button:not(.chaos-btn)' : '.gate .gate-actions .chaos-btn').last().click()
    await page.waitForTimeout(60)
  }
  await page.waitForSelector('.gate', { state: 'detached' })
  // with a keyboard, the first run through the crawl earns "sudo estop". Once inside, a window says so and stays until it is closed:
  // close it (Escape is the same as its OK button). tests/sudo.mjs and tests/fresh-start.mjs look at the window itself.
  const due = await page.evaluate(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return false
    try { return JSON.parse(localStorage.getItem('chaos-sudo') ?? 'null')?.reveal === true } catch { return true } // blocked storage: it may well be coming
  })
  if (due) {
    if (await page.locator('.sudo-reveal').waitFor({ timeout: 20000 }).then(() => true, () => false)) {
      await page.keyboard.press('Escape')
      await page.waitForSelector('.sudo-reveal', { state: 'detached', timeout: 7000 })
    }
  }
}
