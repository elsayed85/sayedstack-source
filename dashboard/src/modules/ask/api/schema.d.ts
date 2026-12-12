export interface paths {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness (dependency-free) */
        get: operations["health_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Readiness (database reachable) */
        get: operations["readiness_ready_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ask a question or start a conversation */
        post: operations["create_ask_v1_threads_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads/by-key": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** My thread, by its return key (X-Ask-Key) */
        get: operations["by_key_ask_v1_threads_by_key_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads/mine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Threads I started while signed in, latest activity first */
        get: operations["mine_ask_v1_threads_mine_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/me/alerts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** How many of my threads have an answer or reply I have not seen */
        get: operations["alerts_ask_v1_me_alerts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads/{thread_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One of my threads */
        get: operations["get_ask_v1_threads__thread_id__get"];
        /** Edit my question while it is pending */
        put: operations["edit_ask_v1_threads__thread_id__put"];
        post?: never;
        /** Delete my thread, in any status */
        delete: operations["delete_ask_v1_threads__thread_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads/{thread_id}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Write in my conversation */
        post: operations["write_ask_v1_threads__thread_id__messages_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads/{thread_id}/seen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** I have read Sayed's latest reply */
        post: operations["seen_ask_v1_threads__thread_id__seen_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/threads/{thread_id}/claim": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Move my anonymous thread to my account (bearer token and X-Ask-Key) */
        post: operations["claim_ask_v1_threads__thread_id__claim_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Public questions, newest or most liked first */
        get: operations["questions_ask_v1_questions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/questions/{thread_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A public question with its follow-ups */
        get: operations["question_ask_v1_questions__thread_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/questions/{thread_id}/like": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Like an answered question (idempotent) */
        put: operations["like_ask_v1_questions__thread_id__like_put"];
        post?: never;
        /** Take my like back (idempotent) */
        delete: operations["unlike_ask_v1_questions__thread_id__like_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/me/likes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Which of these questions I like */
        get: operations["my_likes_ask_v1_me_likes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/topics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Topics with their answered-question counts */
        get: operations["public_ask_v1_topics_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/topics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** All topics, every language */
        get: operations["listed_ask_v1_admin_topics_get"];
        put?: never;
        /** Add a topic */
        post: operations["create_ask_v1_admin_topics_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/topics/{topic_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Change a topic */
        put: operations["update_ask_v1_admin_topics__topic_id__put"];
        post?: never;
        /** Delete a topic */
        delete: operations["delete_ask_v1_admin_topics__topic_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The inbox: one tab, filtered and sorted */
        get: operations["inbox_ask_v1_admin_threads_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/counts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Threads waiting for Sayed, per tab (the nav badge) */
        get: operations["counts_ask_v1_admin_counts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One thread, every message */
        get: operations["get_ask_v1_admin_threads__thread_id__get"];
        put?: never;
        post?: never;
        /** Delete any thread without blocking its asker */
        delete: operations["delete_ask_v1_admin_threads__thread_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Accept a pending question (it shows as open) */
        post: operations["accept_ask_v1_admin_threads__thread_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/decline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Decline a question (it never shows) */
        post: operations["decline_ask_v1_admin_threads__thread_id__decline_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Close a conversation (the asker can reopen it) */
        post: operations["close_ask_v1_admin_threads__thread_id__close_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/spam": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Delete as spam; block the address 7 days */
        post: operations["spam_ask_v1_admin_threads__thread_id__spam_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/answer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Edit the answer */
        put: operations["edit_answer_ask_v1_admin_threads__thread_id__answer_put"];
        /** Answer a question; it goes public at once */
        post: operations["answer_ask_v1_admin_threads__thread_id__answer_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reply in a conversation */
        post: operations["reply_ask_v1_admin_threads__thread_id__messages_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/topic": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Set or clear the topic */
        put: operations["topic_ask_v1_admin_threads__thread_id__topic_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ask/v1/admin/threads/{thread_id}/post": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Point at another post (checked with Content) or detach */
        put: operations["post_ask_v1_admin_threads__thread_id__post_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/internal/v1/user-deletions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Delete everything Ask holds for a member (idempotent) */
        post: operations["delete_internal_v1_user_deletions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/internal/v1/users/{sub}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A member's threads and likes */
        get: operations["export_internal_v1_users__sub__export_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AdminAskerOut */
        AdminAskerOut: {
            /**
             * Kind
             * @enum {string}
             */
            kind: "member" | "anonymous";
            /** Name */
            name: string | null;
            /** Login */
            login: string | null;
            /** Picture */
            picture: string | null;
            /** Nickname */
            nickname: string | null;
        };
        /** AdminThreadOut */
        AdminThreadOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            kind: components["schemas"]["Kind"];
            status: components["schemas"]["Status"];
            /** Is Work */
            is_work: boolean;
            /** Work Purpose */
            work_purpose: ("hiring" | "freelance") | null;
            /** Work Company */
            work_company: string | null;
            /** Title */
            title: string | null;
            /**
             * Excerpt
             * @description The first 160 characters of the opening message
             */
            excerpt: string;
            topic: components["schemas"]["TopicOut"] | null;
            post: components["schemas"]["PostOut"] | null;
            /** Like Count */
            like_count: number;
            /**
             * Waiting
             * @description Waiting for Sayed
             */
            waiting: boolean;
            /** Message Count */
            message_count: number;
            asker: components["schemas"]["AdminAskerOut"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Last Message At
             * Format: date-time
             */
            last_message_at: string;
            /** Messages */
            messages: components["schemas"]["MessageOut"][];
            work: components["schemas"]["WorkOut"] | null;
            follows: components["schemas"]["FollowsOut"] | null;
            /** Show Identity */
            show_identity: boolean;
            /** Follows Id */
            follows_id: string | null;
        };
        /** AdminThreadSummaryOut */
        AdminThreadSummaryOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            kind: components["schemas"]["Kind"];
            status: components["schemas"]["Status"];
            /** Is Work */
            is_work: boolean;
            /** Work Purpose */
            work_purpose: ("hiring" | "freelance") | null;
            /** Work Company */
            work_company: string | null;
            /** Title */
            title: string | null;
            /**
             * Excerpt
             * @description The first 160 characters of the opening message
             */
            excerpt: string;
            topic: components["schemas"]["TopicOut"] | null;
            post: components["schemas"]["PostOut"] | null;
            /** Like Count */
            like_count: number;
            /**
             * Waiting
             * @description Waiting for Sayed
             */
            waiting: boolean;
            /** Message Count */
            message_count: number;
            asker: components["schemas"]["AdminAskerOut"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Last Message At
             * Format: date-time
             */
            last_message_at: string;
        };
        /** AdminTopicOut */
        AdminTopicOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Slug */
            slug: string;
            /** Translations */
            translations: {
                [key: string]: components["schemas"]["TranslationOut"];
            };
            /** Question Count */
            question_count: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** AlertsOut */
        AlertsOut: {
            /**
             * Unseen
             * @description My threads with an answer or reply I have not seen
             */
            unseen: number;
        };
        /** AnswerOut */
        AnswerOut: {
            /** Body */
            body: string;
            /**
             * Answered At
             * Format: date-time
             */
            answered_at: string;
            /** Edited At */
            edited_at: string | null;
        };
        /**
         * AskerThreadOut
         * @description A thread as its asker sees it: everything they wrote, everything Sayed answered.
         */
        AskerThreadOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            kind: components["schemas"]["Kind"];
            status: components["schemas"]["Status"];
            /** Title */
            title: string | null;
            topic: components["schemas"]["TopicOut"] | null;
            post: components["schemas"]["PostOut"] | null;
            work: components["schemas"]["WorkOut"] | null;
            /** Nickname */
            nickname: string | null;
            /** Show Identity */
            show_identity: boolean;
            /** Follows Id */
            follows_id: string | null;
            /** Messages */
            messages: components["schemas"]["MessageOut"][];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /** Has Unseen Reply */
            has_unseen_reply: boolean;
        };
        /**
         * Author
         * @enum {string}
         */
        Author: "asker" | "owner";
        /** BodyIn */
        BodyIn: {
            /** Body */
            body: string;
        };
        /** CreateThreadIn */
        CreateThreadIn: {
            kind: components["schemas"]["Kind"];
            /** Body */
            body: string;
            /** Title */
            title?: string | null;
            /** Topic Id */
            topic_id?: string | null;
            /**
             * Post Id
             * @description Content's id of the blog post this is about
             */
            post_id?: string | null;
            /**
             * Follows Id
             * @description The answered public question this follows up
             */
            follows_id?: string | null;
            /**
             * Nickname
             * @description Conversations only
             */
            nickname?: string | null;
            /**
             * Show Identity
             * @description Members' public questions: show my GitHub name
             * @default false
             */
            show_identity: boolean;
            /** @description Work conversations: who wants to work with Sayed */
            work?: components["schemas"]["WorkIn"] | null;
            /**
             * Website
             * @description Leave empty.
             */
            website?: string | null;
        };
        /** CreatedOut */
        CreatedOut: {
            thread: components["schemas"]["AskerThreadOut"];
            /**
             * Return Key
             * @description Anonymous askers only, shown this once: send it as `X-Ask-Key` to come back.
             */
            return_key: string | null;
        };
        /** DeletionIn */
        DeletionIn: {
            /**
             * Sub
             * Format: uuid
             */
            sub: string;
        };
        /** EditThreadIn */
        EditThreadIn: {
            /** Title */
            title?: string | null;
            /** Body */
            body: string;
            /** Topic Id */
            topic_id?: string | null;
        };
        /** ExportOut */
        ExportOut: {
            /** Threads */
            threads: {
                [key: string]: unknown;
            }[];
            /** Likes */
            likes: components["schemas"]["ask__privacy__adapters__http__LikeOut"][];
        };
        /** FollowsOut */
        FollowsOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Title */
            title: string;
        };
        /** InboxCountsOut */
        InboxCountsOut: {
            /** Work */
            work: number;
            /** Conversations */
            conversations: number;
            /** Questions */
            questions: number;
        };
        /**
         * Kind
         * @enum {string}
         */
        Kind: "question" | "conversation";
        /** MessageIn */
        MessageIn: {
            /** Body */
            body: string;
        };
        /** MessageOut */
        MessageOut: {
            author: components["schemas"]["Author"];
            /** Body */
            body: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Edited At */
            edited_at: string | null;
        };
        /** MyLikesOut */
        MyLikesOut: {
            /**
             * Liked
             * @description The asked questions I like
             */
            liked: string[];
        };
        /** PageOut[AdminThreadSummaryOut] */
        PageOut_AdminThreadSummaryOut_: {
            /** Items */
            items: components["schemas"]["AdminThreadSummaryOut"][];
            /**
             * Next Cursor
             * @description Pass as `cursor` for the next page; null on the last page.
             */
            next_cursor: string | null;
        };
        /** PageOut[AskerThreadOut] */
        PageOut_AskerThreadOut_: {
            /** Items */
            items: components["schemas"]["AskerThreadOut"][];
            /**
             * Next Cursor
             * @description Pass as `cursor` for the next page; null on the last page.
             */
            next_cursor: string | null;
        };
        /** PostMoveIn */
        PostMoveIn: {
            /**
             * Post Id
             * @description null detaches the thread from its post
             */
            post_id: string | null;
        };
        /** PostOut */
        PostOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Lang */
            lang: string;
            /** Slug */
            slug: string;
            /** Title */
            title: string;
        };
        /**
         * ProblemDocument
         * @description The shape of every error response (documented in OpenAPI).
         */
        ProblemDocument: {
            /** Type */
            type: string;
            /** Title */
            title: string;
            /** Status */
            status: number;
            /** Detail */
            detail?: string | null;
            /** Request Id */
            request_id?: string | null;
        } & {
            [key: string]: unknown;
        };
        /**
         * PublicAskerOut
         * @description A member who chose to show their GitHub identity on their public question.
         */
        PublicAskerOut: {
            /** Name */
            name: string | null;
            /** Login */
            login: string | null;
            /** Picture */
            picture: string | null;
        };
        /** PublicPageOut */
        PublicPageOut: {
            /** Items */
            items: components["schemas"]["PublicQuestionOut"][];
            /**
             * Next Cursor
             * @description Pass as `cursor` for the next page; null on the last page.
             */
            next_cursor: string | null;
            /**
             * Total
             * @description How many questions match, across all pages
             */
            total: number;
        };
        /** PublicQuestionDetailOut */
        PublicQuestionDetailOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            status: components["schemas"]["Status"];
            /** Title */
            title: string | null;
            /** Question */
            question: string;
            answer: components["schemas"]["AnswerOut"] | null;
            topic: components["schemas"]["TopicOut"] | null;
            post: components["schemas"]["PostOut"] | null;
            /** Like Count */
            like_count: number;
            asker: components["schemas"]["PublicAskerOut"] | null;
            /** Follows Id */
            follows_id: string | null;
            /** Follow Up Count */
            follow_up_count: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Follow Ups
             * @description Public follow-up questions, oldest first
             */
            follow_ups: components["schemas"]["PublicQuestionOut"][];
        };
        /** PublicQuestionOut */
        PublicQuestionOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            status: components["schemas"]["Status"];
            /** Title */
            title: string | null;
            /** Question */
            question: string;
            answer: components["schemas"]["AnswerOut"] | null;
            topic: components["schemas"]["TopicOut"] | null;
            post: components["schemas"]["PostOut"] | null;
            /** Like Count */
            like_count: number;
            asker: components["schemas"]["PublicAskerOut"] | null;
            /** Follows Id */
            follows_id: string | null;
            /** Follow Up Count */
            follow_up_count: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** PublicTopicOut */
        PublicTopicOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Slug */
            slug: string;
            /** Name */
            name: string;
            /** Description */
            description: string | null;
            /**
             * Question Count
             * @description Answered public questions in this topic
             */
            question_count: number;
        };
        /**
         * Status
         * @enum {string}
         */
        Status: "pending" | "open" | "answered" | "declined" | "awaiting_owner" | "awaiting_asker" | "closed";
        /** TopicAssignIn */
        TopicAssignIn: {
            /** Topic Id */
            topic_id: string | null;
        };
        /** TopicIn */
        TopicIn: {
            /** Slug */
            slug: string;
            /**
             * Translations
             * @description `en` required; also `de`, `ar`
             */
            translations: {
                [key: string]: components["schemas"]["TranslationIn"];
            };
        };
        /** TopicOut */
        TopicOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Slug */
            slug: string;
            /** Name */
            name: string;
        };
        /** TranslationIn */
        TranslationIn: {
            /** Name */
            name: string;
            /** Description */
            description?: string | null;
        };
        /** TranslationOut */
        TranslationOut: {
            /** Name */
            name: string;
            /** Description */
            description: string | null;
        };
        /** WorkIn */
        WorkIn: {
            /**
             * Purpose
             * @description `hiring` or `freelance`
             */
            purpose: string;
            /** Name */
            name?: string | null;
            /** Company */
            company?: string | null;
            /** Link */
            link?: string | null;
            /**
             * Contact
             * @description An email address or an http(s) URL
             */
            contact?: string | null;
        };
        /** WorkOut */
        WorkOut: {
            /**
             * Purpose
             * @enum {string}
             */
            purpose: "hiring" | "freelance";
            /** Name */
            name: string | null;
            /** Company */
            company: string | null;
            /** Link */
            link: string | null;
            /** Contact */
            contact: string | null;
        };
        /** LikeOut */
        ask__privacy__adapters__http__LikeOut: {
            /**
             * Question Id
             * Format: uuid
             */
            question_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** LikeOut */
        ask__threads__adapters__schemas__LikeOut: {
            /** Liked */
            liked: boolean;
            /** Like Count */
            like_count: number;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    health_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: string;
                    };
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    readiness_ready_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    create_ask_v1_threads_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateThreadIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CreatedOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    by_key_ask_v1_threads_by_key_get: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AskerThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    mine_ask_v1_threads_mine_get: {
        parameters: {
            query?: {
                limit?: number;
                /** @description `next_cursor` from the previous page */
                cursor?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PageOut_AskerThreadOut_"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    alerts_ask_v1_me_alerts_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AlertsOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    get_ask_v1_threads__thread_id__get: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AskerThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    edit_ask_v1_threads__thread_id__put: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EditThreadIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AskerThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    delete_ask_v1_threads__thread_id__delete: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    write_ask_v1_threads__thread_id__messages_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MessageIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AskerThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    seen_ask_v1_threads__thread_id__seen_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    claim_ask_v1_threads__thread_id__claim_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description A return key, for anonymous askers */
                "X-Ask-Key"?: string | null;
            };
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AskerThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    questions_ask_v1_questions_get: {
        parameters: {
            query?: {
                /** @description Only questions about these posts (a post's translations, up to 10 ids) */
                post_id?: string[];
                status?: "answered" | "open" | "public";
                sort?: "newest" | "likes";
                /** @description Topic slug */
                topic?: string | null;
                lang?: "en" | "de" | "ar";
                limit?: number;
                /** @description `next_cursor` from the previous page */
                cursor?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicPageOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    question_ask_v1_questions__thread_id__get: {
        parameters: {
            query?: {
                lang?: "en" | "de" | "ar";
            };
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicQuestionDetailOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    like_ask_v1_questions__thread_id__like_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ask__threads__adapters__schemas__LikeOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    unlike_ask_v1_questions__thread_id__like_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ask__threads__adapters__schemas__LikeOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    my_likes_ask_v1_me_likes_get: {
        parameters: {
            query?: {
                question_id?: string[];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyLikesOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    public_ask_v1_topics_get: {
        parameters: {
            query?: {
                lang?: "en" | "de" | "ar";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicTopicOut"][];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    listed_ask_v1_admin_topics_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminTopicOut"][];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    create_ask_v1_admin_topics_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TopicIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminTopicOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    update_ask_v1_admin_topics__topic_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                topic_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TopicIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminTopicOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    delete_ask_v1_admin_topics__topic_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                topic_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    inbox_ask_v1_admin_threads_get: {
        parameters: {
            query?: {
                tab?: "work" | "conversations" | "questions";
                status?: ("waiting" | "pending" | "open" | "answered" | "declined" | "awaiting_owner" | "awaiting_asker" | "closed") | null;
                post_id?: string | null;
                about?: ("post" | "general") | null;
                topic_id?: string | null;
                /** @description Words in the title or any message */
                q?: string | null;
                sort?: "activity" | "age" | "likes";
                limit?: number;
                /** @description `next_cursor` from the previous page */
                cursor?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PageOut_AdminThreadSummaryOut_"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    counts_ask_v1_admin_counts_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InboxCountsOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    get_ask_v1_admin_threads__thread_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    delete_ask_v1_admin_threads__thread_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    accept_ask_v1_admin_threads__thread_id__accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    decline_ask_v1_admin_threads__thread_id__decline_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    close_ask_v1_admin_threads__thread_id__close_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    spam_ask_v1_admin_threads__thread_id__spam_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    edit_answer_ask_v1_admin_threads__thread_id__answer_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BodyIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    answer_ask_v1_admin_threads__thread_id__answer_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BodyIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    reply_ask_v1_admin_threads__thread_id__messages_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BodyIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    topic_ask_v1_admin_threads__thread_id__topic_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TopicAssignIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    post_ask_v1_admin_threads__thread_id__post_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                thread_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PostMoveIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminThreadOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    delete_internal_v1_user_deletions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeletionIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
    export_internal_v1_users__sub__export_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sub: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExportOut"];
                };
            };
            /** @description Problem details */
            "4XX": {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": unknown;
                    "application/json": components["schemas"]["ProblemDocument"];
                };
            };
        };
    };
}
