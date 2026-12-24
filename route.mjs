import { calculatePlan } from './rush.mjs'
self.onmessage = ({ data }) => self.postMessage(calculatePlan(data))
