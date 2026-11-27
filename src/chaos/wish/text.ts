// The wish voucher's words. In English, the voucher's main line, the fine print and the mail's question are the owner's own.
// The Japanese needs a native reader before it is relied on (jaReview: needs-native-review).
export type Lang = 'en' | 'ja'

export const WISH_TEXT = {
  kicker: { en: 'Wish voucher', ja: '願いの引換券' },
  text: { en: 'All achievements found. Idris now owes you one small wish. The robot witnessed it.', ja: '実績をすべて見つけました。Idrisはあなたの小さな願いを1つ叶えることになりました。ロボットが証人です。' },
  legend: { en: 'The legendary line is optional. It is still out there.', ja: '「伝説の一言」は対象外です。まだどこかに潜んでいます。' },
  code: { en: 'Voucher code', ja: '引換券コード' },
  issued: { en: 'Issued', ja: '発行日' },
  expires: { en: 'Valid until', ja: '有効期限' },
  clean: { en: 'Solved clean', ja: '自力で達成' },
  helped: { en: 'Solved with help', ja: 'ヒントで解決' },
  expired: { en: 'Expired', ja: '期限切れ' },
  expiredNote: { en: 'This voucher has run out. The robot still remembers that you did it.', ja: 'この引換券は期限が切れました。それでも、あなたの達成はロボットが覚えています。' },
  claim: { en: 'Claim your wish', ja: '願いを申し込む' },
  claimNote: { en: 'Opens an email to {email}. Nothing goes until you send it.', ja: '{email} 宛てのメールが開きます。自分で送信するまで、何も送られません。' },
  copy: { en: 'No mail app? Copy the details', ja: 'メールアプリがない場合は内容をコピー' },
  copied: { en: 'Copied. Send it to {email}.', ja: 'コピーしました。{email} に送ってください。' },
  copyFailed: { en: 'Could not copy. Send the code and the date to {email}.', ja: 'コピーできませんでした。コードと日付を {email} に送ってください。' },
  fine: { en: 'Reasonable, legal and Idris-sized. No wishing for more wishes. Idris may say no. Valid for 6 months.', ja: '常識の範囲内で、合法で、Idrisサイズ。願いを増やす願いは不可。Idrisは断ることがあります。有効期限は6か月です。' },
  limits: { en: 'Small means free and under an hour. One per person, for the first 10 people who claim.', ja: '「小さな」とは、無料で1時間以内のこと。1人1回、申し込み先着10名まで。' },
  keep: { en: 'It stays in this browser, in the achievements list. A screenshot is a good idea too.', ja: 'このブラウザに保存され、実績一覧から開けます。スクリーンショットもおすすめです。' },
  close: { en: 'Close', ja: '閉じる' },
  sample: { en: 'Test only', ja: 'テスト用' },
  sampleMail: { en: '(A test voucher: not a real claim.)', ja: '（テスト用の引換券です。実際の申し込みではありません。）' },
  reopen: { en: 'Your wish voucher', ja: '願いの引換券を見る' },
  tease: { en: '??? a prize for the thorough.', ja: '??? 隅々まで調べた人に、ごほうび。' },
  mailSubject: { en: 'Wish claim {code}', ja: '願いの申し込み {code}' },
  mailBody: {
    en: 'Hi Idris,\n\nI found everything on your site and I am claiming my wish.\n\nVoucher code: {code}\nIssued: {issued}\nValid until: {expires}\n{solved}\n\nWhich secret took you longest?\n\n\nMy wish:\n\n',
    ja: 'Idrisさんへ\n\nサイトの実績をすべて見つけたので、願いを申し込みます。\n\n引換券コード：{code}\n発行日：{issued}\n有効期限：{expires}\n{solved}\n\nいちばん時間がかかった秘密はどれですか？\n\n\n私の願い：\n\n',
  },
} satisfies Record<string, Record<Lang, string>>
