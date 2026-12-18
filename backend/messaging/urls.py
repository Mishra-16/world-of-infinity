from django.urls import path

from .views import (
    PersonalConversationView,
    MarkMessagesReadView,
    UnreadMessageCountView,
    GroupListCreateView,
    GroupConversationView,
    AddGroupMemberView,
    RemoveGroupMemberView,
)

urlpatterns = [
    path(
        "personal/<int:friend_id>/",
        PersonalConversationView.as_view(),
        name="personal_conversation"
    ),
    path(
        "personal/<int:friend_id>/read/",
        MarkMessagesReadView.as_view(),
        name="mark_messages_read"
    ),
    path(
        "unread/",
        UnreadMessageCountView.as_view(),
        name="unread_message_count"
    ),
    path(
        "groups/",
        GroupListCreateView.as_view(),
        name="group_list_create"
    ),
    path(
        "groups/<int:group_id>/messages/",
        GroupConversationView.as_view(),
        name="group_conversation"
    ),
    path(
        "groups/<int:group_id>/members/",
        AddGroupMemberView.as_view(),
        name="add_group_member"
    ),
    path(
        "groups/<int:group_id>/members/<int:member_id>/",
        RemoveGroupMemberView.as_view(),
        name="remove_group_member"
    ),
]