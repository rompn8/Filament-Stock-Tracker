// Publishes firestore.rules with the Firebase Admin SDK (GitHub Actions; needs GOOGLE_APPLICATION_CREDENTIALS).
// Uses the Security Rules API directly, which the Firebase "Admin SDK" service account is allowed to call.
import { readFileSync } from 'node:fs'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getSecurityRules } from 'firebase-admin/security-rules'

const sa = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'))
initializeApp({ credential: applicationDefault(), projectId: sa.project_id })
const source = readFileSync('firestore.rules', 'utf8')
const ruleset = await getSecurityRules().releaseFirestoreRulesetFromSource(source)
console.log(`Published Firestore rules to ${sa.project_id}: ${ruleset.name} (${ruleset.createTime})`)
