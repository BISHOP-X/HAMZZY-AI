import { webhook } from '../server/payment.js'

export default { fetch: request => webhook(request) }
