import json

import pytest

from coordinator.contracts import (
    CoordinatorAiConfig,
    CoordinatorAttachment,
    CoordinatorContext,
    CoordinatorRunRequest,
    CoordinatorRunResponse,
    CoordinatorTool,
)
from plot.contracts import ProcessingStatus


class TestCoordinatorAiConfig:
    def test_with_all_fields(self):
        config = CoordinatorAiConfig(
            api_key="test-key",
            model="gpt-4",
            base_url="https://api.example.com",
        )
        assert config.api_key == "test-key"
        assert config.model == "gpt-4"
        assert config.base_url == "https://api.example.com"

    def test_camel_case_aliases(self):
        data = {
            "apiKey": "test-key",
            "model": "gpt-4",
            "baseUrl": "https://api.example.com",
        }
        config = CoordinatorAiConfig.model_validate(data)
        assert config.api_key == "test-key"
        assert config.base_url == "https://api.example.com"

    def test_dump_with_camel_case_aliases(self):
        config = CoordinatorAiConfig(
            api_key="test-key",
            model="gpt-4",
            base_url="https://api.example.com",
        )
        dumped = config.model_dump(by_alias=True)
        assert dumped["apiKey"] == "test-key"
        assert dumped["baseUrl"] == "https://api.example.com"

    def test_optional_fields(self):
        config = CoordinatorAiConfig(model="gpt-4")
        assert config.api_key is None
        assert config.model == "gpt-4"
        assert config.base_url is None


class TestCoordinatorAttachment:
    def test_with_all_fields(self):
        attachment = CoordinatorAttachment(
            id="att-1",
            name="document.pdf",
            mime_type="application/pdf",
            size_bytes=1024,
            extracted_text="Sample text",
            processing_status="ready",
            processing_error=None,
        )
        assert attachment.id == "att-1"
        assert attachment.name == "document.pdf"
        assert attachment.mime_type == "application/pdf"
        assert attachment.size_bytes == 1024
        assert attachment.extracted_text == "Sample text"
        assert attachment.processing_status == "ready"

    def test_camel_case_aliases(self):
        data = {
            "id": "att-1",
            "name": "document.pdf",
            "mimeType": "application/pdf",
            "sizeBytes": 1024,
            "extractedText": "Sample text",
            "processingStatus": "ready",
            "processingError": None,
        }
        attachment = CoordinatorAttachment.model_validate(data)
        assert attachment.mime_type == "application/pdf"
        assert attachment.size_bytes == 1024
        assert attachment.extracted_text == "Sample text"
        assert attachment.processing_status == "ready"

    def test_dump_with_camel_case_aliases(self):
        attachment = CoordinatorAttachment(
            id="att-1",
            name="document.pdf",
            mime_type="application/pdf",
            size_bytes=1024,
            extracted_text="Sample text",
            processing_status="ready",
        )
        dumped = attachment.model_dump(by_alias=True)
        assert dumped["mimeType"] == "application/pdf"
        assert dumped["sizeBytes"] == 1024
        assert dumped["extractedText"] == "Sample text"
        assert dumped["processingStatus"] == "ready"

    def test_size_bytes_validation(self):
        with pytest.raises(ValueError):
            CoordinatorAttachment(
                id="att-1",
                name="document.pdf",
                mime_type="application/pdf",
                size_bytes=-1,
                processing_status="ready",
            )

    def test_optional_extracted_text_and_error(self):
        attachment = CoordinatorAttachment(
            id="att-1",
            name="document.pdf",
            mime_type="application/pdf",
            size_bytes=1024,
            processing_status="ready",
        )
        assert attachment.extracted_text is None
        assert attachment.processing_error is None


class TestCoordinatorContext:
    def test_with_all_fields(self):
        context = CoordinatorContext(
            chat_id="chat-123",
            user_id="user-456",
            locale="en-US",
            messages=[],
            attachments=[],
        )
        assert context.chat_id == "chat-123"
        assert context.user_id == "user-456"
        assert context.locale == "en-US"

    def test_default_locale(self):
        context = CoordinatorContext(
            chat_id="chat-123",
            user_id="user-456",
        )
        assert context.locale == "pt-BR"

    def test_camel_case_aliases(self):
        data = {
            "chatId": "chat-123",
            "userId": "user-456",
        }
        context = CoordinatorContext.model_validate(data)
        assert context.chat_id == "chat-123"
        assert context.user_id == "user-456"

    def test_dump_with_camel_case_aliases(self):
        context = CoordinatorContext(
            chat_id="chat-123",
            user_id="user-456",
        )
        dumped = context.model_dump(by_alias=True)
        assert dumped["chatId"] == "chat-123"
        assert dumped["userId"] == "user-456"

    def test_with_messages_and_attachments(self):
        from plot.contracts import AgentMessage

        context = CoordinatorContext(
            chat_id="chat-123",
            user_id="user-456",
            messages=[
                AgentMessage(role="user", content="Hello"),
                AgentMessage(role="assistant", content="Hi there"),
            ],
            attachments=[
                CoordinatorAttachment(
                    id="att-1",
                    name="doc.pdf",
                    mime_type="application/pdf",
                    size_bytes=1024,
                    processing_status="ready",
                )
            ],
        )
        assert len(context.messages) == 2
        assert len(context.attachments) == 1


class TestCoordinatorRunRequest:
    def test_minimal_required_fields(self):
        request = CoordinatorRunRequest(
            request_id="req-1",
            tool="generate_plot",
            user_message="Create a plot",
            context=CoordinatorContext(
                chat_id="chat-1",
                user_id="user-1",
            ),
        )
        assert request.request_id == "req-1"
        assert request.tool == "generate_plot"
        assert request.user_message == "Create a plot"
        assert request.ai_provider is None
        assert request.ai_config is None
        assert request.tool_params is None

    def test_camel_case_round_trip_minimal(self):
        """Test minimal request with camelCase JSON input"""
        camel_data = {
            "requestId": "req-1",
            "tool": "generate_plot",
            "userMessage": "Create a plot",
            "context": {
                "chatId": "chat-1",
                "userId": "user-1",
            },
        }
        request = CoordinatorRunRequest.model_validate(camel_data)
        assert request.request_id == "req-1"
        assert request.user_message == "Create a plot"
        assert request.context.chat_id == "chat-1"

        dumped = request.model_dump(by_alias=True)
        assert dumped["requestId"] == "req-1"
        assert dumped["userMessage"] == "Create a plot"

    def test_with_all_optional_fields(self):
        request = CoordinatorRunRequest(
            request_id="req-1",
            tool="web_search",
            user_message="Search for weather",
            context=CoordinatorContext(
                chat_id="chat-1",
                user_id="user-1",
            ),
            ai_provider="openai",
            ai_config=CoordinatorAiConfig(
                api_key="sk-test",
                model="gpt-4",
            ),
            tool_params={"location": "São Paulo"},
        )
        assert request.ai_provider == "openai"
        assert request.ai_config.api_key == "sk-test"
        assert request.tool_params["location"] == "São Paulo"

    def test_camel_case_with_optional_fields(self):
        """Test full request with optional fields in camelCase"""
        camel_data = {
            "requestId": "req-1",
            "tool": "web_search",
            "userMessage": "Search for weather",
            "context": {
                "chatId": "chat-1",
                "userId": "user-1",
            },
            "aiProvider": "openai",
            "aiConfig": {
                "apiKey": "sk-test",
                "model": "gpt-4",
                "baseUrl": "https://api.example.com",
            },
            "toolParams": {
                "location": "São Paulo",
                "query": "weather",
            },
        }
        request = CoordinatorRunRequest.model_validate(camel_data)
        assert request.request_id == "req-1"
        assert request.ai_provider == "openai"
        assert request.ai_config.api_key == "sk-test"
        assert request.ai_config.base_url == "https://api.example.com"
        assert request.tool_params["location"] == "São Paulo"

        dumped = request.model_dump(by_alias=True)
        assert dumped["aiProvider"] == "openai"
        assert dumped["aiConfig"]["apiKey"] == "sk-test"
        assert dumped["aiConfig"]["baseUrl"] == "https://api.example.com"
        assert dumped["toolParams"]["location"] == "São Paulo"

    def test_tool_params_arbitrary_dict(self):
        """Verify tool_params bypasses field validation and accepts arbitrary dict"""
        arbitrary_params = {
            "nested": {"deep": {"value": 42}},
            "list": [1, 2, 3],
            "string": "test",
            "number": 3.14,
            "boolean": True,
            "null": None,
        }
        request = CoordinatorRunRequest(
            request_id="req-1",
            tool="generate_plot",
            user_message="test",
            context=CoordinatorContext(
                chat_id="chat-1",
                user_id="user-1",
            ),
            tool_params=arbitrary_params,
        )
        assert request.tool_params == arbitrary_params

    def test_user_message_max_length(self):
        """Test user_message max_length constraint"""
        # Valid: exactly 4000 chars
        long_message = "x" * 4000
        request = CoordinatorRunRequest(
            request_id="req-1",
            tool="generate_plot",
            user_message=long_message,
            context=CoordinatorContext(
                chat_id="chat-1",
                user_id="user-1",
            ),
        )
        assert len(request.user_message) == 4000

        # Invalid: 4001 chars
        too_long_message = "x" * 4001
        with pytest.raises(ValueError):
            CoordinatorRunRequest(
                request_id="req-1",
                tool="generate_plot",
                user_message=too_long_message,
                context=CoordinatorContext(
                    chat_id="chat-1",
                    user_id="user-1",
                ),
            )

    def test_all_tools_are_valid(self):
        """Verify all CoordinatorTool values work"""
        tools = [
            "generate_plot",
            "web_search",
            "web_extract",
            "image_search",
            "get_weather",
            "open_browser",
        ]
        for tool in tools:
            request = CoordinatorRunRequest(
                request_id=f"req-{tool}",
                tool=tool,
                user_message="test",
                context=CoordinatorContext(
                    chat_id="chat-1",
                    user_id="user-1",
                ),
            )
            assert request.tool == tool


class TestCoordinatorRunResponse:
    def test_successful_response(self):
        response = CoordinatorRunResponse(
            tool="generate_plot",
            output={"chart": "bar"},
            success=True,
            message="Plot generated successfully",
        )
        assert response.tool == "generate_plot"
        assert response.success is True
        assert response.output == {"chart": "bar"}

    def test_error_response(self):
        response = CoordinatorRunResponse(
            tool="web_search",
            output=None,
            success=False,
            message="Search failed",
        )
        assert response.success is False
        assert response.message == "Search failed"

    def test_camel_case_aliases_response(self):
        data = {
            "tool": "get_weather",
            "output": {"temp": 25},
            "success": True,
            "message": "Weather fetched",
        }
        response = CoordinatorRunResponse.model_validate(data)
        assert response.tool == "get_weather"
        assert response.output == {"temp": 25}

    def test_dump_with_camel_case_aliases_response(self):
        response = CoordinatorRunResponse(
            tool="open_browser",
            output=None,
            success=True,
            message="Browser opened",
        )
        dumped = response.model_dump(by_alias=True)
        assert dumped["tool"] == "open_browser"
        assert dumped["success"] is True


class TestCoordinatorIntegration:
    def test_full_round_trip_json(self):
        """Test complete JSON serialization/deserialization cycle"""
        original_dict = {
            "requestId": "req-full-test",
            "tool": "web_extract",
            "userMessage": "Extract data from webpage",
            "context": {
                "chatId": "chat-integration",
                "userId": "user-integration",
                "locale": "en-US",
                "messages": [],
                "attachments": [],
            },
            "aiProvider": "anthropic",
            "aiConfig": {
                "apiKey": "sk-ant-test",
                "model": "claude-3",
                "baseUrl": None,
            },
            "toolParams": {
                "url": "https://example.com",
                "selector": ".content",
            },
        }

        # Deserialize from camelCase
        request = CoordinatorRunRequest.model_validate(original_dict)

        # Verify all fields
        assert request.request_id == "req-full-test"
        assert request.tool == "web_extract"
        assert request.user_message == "Extract data from webpage"
        assert request.context.chat_id == "chat-integration"
        assert request.context.user_id == "user-integration"
        assert request.ai_provider == "anthropic"
        assert request.ai_config.api_key == "sk-ant-test"
        assert request.tool_params["url"] == "https://example.com"

        # Serialize back to camelCase
        serialized = request.model_dump(by_alias=True)
        assert serialized["requestId"] == "req-full-test"
        assert serialized["userMessage"] == "Extract data from webpage"
        assert serialized["context"]["chatId"] == "chat-integration"
        assert serialized["aiConfig"]["apiKey"] == "sk-ant-test"

        # Re-deserialize to ensure consistency
        request2 = CoordinatorRunRequest.model_validate(serialized)
        assert request2.request_id == request.request_id
        assert request2.user_message == request.user_message

    def test_context_with_complex_attachments(self):
        """Test CoordinatorContext with multiple attachments"""
        attachments = [
            CoordinatorAttachment(
                id="att-1",
                name="data.csv",
                mime_type="text/csv",
                size_bytes=2048,
                extracted_text="col1,col2\n1,2",
                processing_status="ready",
            ),
            CoordinatorAttachment(
                id="att-2",
                name="image.png",
                mime_type="image/png",
                size_bytes=5120,
                processing_status="unsupported",
                processing_error="Image processing not available",
            ),
        ]

        context = CoordinatorContext(
            chat_id="chat-1",
            user_id="user-1",
            attachments=attachments,
        )

        assert len(context.attachments) == 2
        assert context.attachments[0].extracted_text == "col1,col2\n1,2"
        assert context.attachments[1].processing_error == "Image processing not available"

        # Test serialization
        serialized = context.model_dump(by_alias=True)
        assert len(serialized["attachments"]) == 2
        assert serialized["attachments"][0]["mimeType"] == "text/csv"
        assert serialized["attachments"][1]["processingError"] == "Image processing not available"
