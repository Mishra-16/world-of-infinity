from django.urls import path
from .pin_views import ConversationPinView
from .message_actions import MessageActionView
from .attachment_views import MessageAttachmentView
from .views import (
    PersonalConversationView, MarkMessagesReadView, UnreadMessageCountView,
    GroupListCreateView, GroupConversationView, AddGroupMemberView,
    RemoveGroupMemberView,
)
from .clear_views import ConversationClearView

urlpatterns = [
    path("personal/<int:friend_id>/", PersonalConversationView.as_view(), name="personal_conversation"),
    path("personal/<int:friend_id>/read/", MarkMessagesReadView.as_view(), name="mark_messages_read"),
    path("unread/", UnreadMessageCountView.as_view(), name="unread_message_count"),
    path("groups/", GroupListCreateView.as_view(), name="group_list_create"),
    path("groups/<int:group_id>/messages/", GroupConversationView.as_view(), name="group_conversation"),
    path("groups/<int:group_id>/members/", AddGroupMemberView.as_view(), name="add_group_member"),
    path("groups/<int:group_id>/members/<int:member_id>/", RemoveGroupMemberView.as_view(), name="remove_group_member"),
    path("actions/<str:kind>/<int:message_id>/", MessageActionView.as_view(), name="message_action"),
    path("personal/<int:conversation_id>/pin/", ConversationPinView.as_view(), {"kind": "personal"}, name="personal_message_pin"),
    path("groups/<int:conversation_id>/pin/", ConversationPinView.as_view(), {"kind": "group"}, name="group_message_pin"),
    path("attachments/<str:kind>/<int:message_id>/", MessageAttachmentView.as_view(), name="message_attachment"),
]

urlpatterns += [
    path(
        "personal/<int:conversation_id>/clear/",
        ConversationClearView.as_view(),
        {"kind": "personal"},
        name="personal_conversation_clear"
    ),

    path(
        "groups/<int:conversation_id>/clear/",
        ConversationClearView.as_view(),
        {"kind": "group"},
        name="group_conversation_clear"
    ),
]