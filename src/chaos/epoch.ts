// Which "everyone starts from zero" release this is. Raise it to reset again.
// Every saved copy of the progress says which release it belongs to (the record carries the number, the cookie has it in its name),
// so a copy from an earlier one is ignored wherever it turns up. Console and Remix state from before it is cleared once.
// A wish voucher already given is a promise and is not touched.
export const EPOCH = 3 // 3, not 2: a copy of the site with 2 was public for a while, so its visitors start again with everyone else
export const EPOCH_KEY = 'chaos-epoch'
