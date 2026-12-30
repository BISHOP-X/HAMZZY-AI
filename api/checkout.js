import { checkout } from '../server/payment.js'

export default { fetch: request => checkout(request) }
