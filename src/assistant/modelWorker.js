// Runs the on-device model off the main thread so the form stays responsive.
import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm'

const handler = new WebWorkerMLCEngineHandler()
self.onmessage = message => handler.onmessage(message)
