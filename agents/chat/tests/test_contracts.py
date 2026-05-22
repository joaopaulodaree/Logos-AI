import pytest

from chat.contracts import AgUiEventType, ChatAgentRunRequest, ChatContext, ChatEnrichedMessage, ClassifyIntentResponse, PlanningStep


class TestAgUiEventType:
    def test_ag_ui_event_type_values(self):
        """Test all 10 enum values match expected strings."""
        assert AgUiEventType.RUN_STARTED == "RUN_STARTED"
        assert AgUiEventType.TEXT_MESSAGE_START == "TEXT_MESSAGE_START"
        assert AgUiEventType.TEXT_MESSAGE_CONTENT == "TEXT_MESSAGE_CONTENT"
        assert AgUiEventType.TEXT_MESSAGE_END == "TEXT_MESSAGE_END"
        assert AgUiEventType.TOOL_CALL_START == "TOOL_CALL_START"
        assert AgUiEventType.TOOL_CALL_ARGS == "TOOL_CALL_ARGS"
        assert AgUiEventType.TOOL_CALL_END == "TOOL_CALL_END"
        assert AgUiEventType.TOOL_CALL_RESULT == "TOOL_CALL_RESULT"
        assert AgUiEventType.RUN_FINISHED == "RUN_FINISHED"
        assert AgUiEventType.RUN_ERROR == "RUN_ERROR"


class TestChatContextAliases:
    def test_context_aliases(self):
        """Test that chatId/userId map to chat_id/user_id."""
        context = ChatContext.model_validate({
            "chatId": "c1",
            "userId": "u1",
        })
        assert context.chat_id == "c1"
        assert context.user_id == "u1"
        assert context.locale == "pt-BR"
        assert context.messages == []
        assert context.project_context is None
        assert context.user_instructions is None


class TestChatEnrichedMessage:
    def test_chat_enriched_message_accepts_list_content(self):
        msg = ChatEnrichedMessage(
            role="user",
            content=[{"type": "text", "text": "oi"}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,abc"}}],
        )
        assert isinstance(msg.content, list)

    def test_enriched_message_with_attachments(self):
        """Test that message with attachments field validates."""
        message = ChatEnrichedMessage.model_validate({
            "id": "msg1",
            "role": "user",
            "content": "Hello",
            "attachments": [],
        })
        assert message.id == "msg1"
        assert message.role == "user"
        assert message.content == "Hello"
        assert message.attachments == []


class TestChatAgentRunRequest:
    def test_request_validates_camelcase(self):
        """Test ChatAgentRunRequest validates with camelCase input."""
        request = ChatAgentRunRequest.model_validate({
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
            },
        })
        assert request.request_id == "r1"
        assert request.thread_id == "t1"
        assert request.run_id == "run1"
        assert request.context.chat_id == "c1"
        assert request.context.user_id == "u1"
        assert request.ai_provider is None
        assert request.ai_config is None

    def test_request_with_ai_config(self):
        """Test ChatAgentRunRequest with ai_config."""
        request = ChatAgentRunRequest.model_validate({
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
            },
            "aiProvider": "openai",
            "aiConfig": {
                "apiKey": "sk-test",
                "model": "gpt-4",
                "baseUrl": "https://api.openai.com/v1",
            },
        })
        assert request.ai_provider == "openai"
        assert request.ai_config is not None
        assert request.ai_config.api_key == "sk-test"
        assert request.ai_config.model == "gpt-4"
        assert request.ai_config.base_url == "https://api.openai.com/v1"


class TestClassifyIntentResponseSerialization:
    def test_serializes_with_camelcase_alias(self):
        """ClassifyIntentResponse.model_dump(by_alias=True) must use isPlanning, not is_planning.

        Regression test: the FastAPI endpoint was missing response_model_by_alias=True,
        causing the response to serialize as is_planning (snake_case). The frontend reads
        data.isPlanning, so it always received undefined and never showed PlanningCard.
        """
        step = PlanningStep(id="s1", title="Step 1", description="Desc", enabled=True)
        response = ClassifyIntentResponse(isPlanning=True, steps=[step])

        dumped = response.model_dump(by_alias=True)

        assert "isPlanning" in dumped, "must serialize as isPlanning (camelCase)"
        assert "is_planning" not in dumped, "must NOT serialize as is_planning (snake_case)"
        assert dumped["isPlanning"] is True
        assert len(dumped["steps"]) == 1
