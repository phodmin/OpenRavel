use super::*;

const DASHBOARD_THREAD_DEFAULT_LIMIT: u32 = 5;
const DASHBOARD_THREAD_MAX_LIMIT: u32 = 20;

#[derive(Clone)]
pub(crate) struct DashboardRequestProcessor {
    account_processor: AccountRequestProcessor,
    thread_processor: ThreadRequestProcessor,
}

impl DashboardRequestProcessor {
    pub(crate) fn new(
        account_processor: AccountRequestProcessor,
        thread_processor: ThreadRequestProcessor,
    ) -> Self {
        Self {
            account_processor,
            thread_processor,
        }
    }

    pub(crate) async fn read(
        &self,
        params: DashboardReadParams,
    ) -> Result<DashboardReadResponse, JSONRPCErrorError> {
        let DashboardReadParams {
            refresh_token,
            thread_limit,
        } = params;
        let account = self
            .account_processor
            .get_account_response(GetAccountParams { refresh_token })
            .await?;
        let threads = self
            .thread_processor
            .thread_list_response_inner(ThreadListParams {
                cursor: None,
                limit: Some(
                    thread_limit
                        .unwrap_or(DASHBOARD_THREAD_DEFAULT_LIMIT)
                        .clamp(1, DASHBOARD_THREAD_MAX_LIMIT),
                ),
                sort_key: Some(ThreadSortKey::UpdatedAt),
                sort_direction: Some(SortDirection::Desc),
                model_providers: None,
                source_kinds: None,
                archived: Some(false),
                cwd: None,
                use_state_db_only: false,
                search_term: None,
            })
            .await?;

        Ok(DashboardReadResponse {
            account: account.account,
            requires_openai_auth: account.requires_openai_auth,
            recent_threads: threads.data,
        })
    }
}
