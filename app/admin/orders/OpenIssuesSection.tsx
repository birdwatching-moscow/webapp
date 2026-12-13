import { OpenIssuesTable, findOpenIssues } from './OpenIssuesTable'

/** «Требуют проверки» list — streamed in its own Suspense so the search form never waits for it. */
export const OpenIssuesSection = async () => <OpenIssuesTable orders={await findOpenIssues()} />
