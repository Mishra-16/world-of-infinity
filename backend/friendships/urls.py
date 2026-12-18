from django.urls import path

from .views import (
    UserSearchView,
    SendFriendRequestView,
    FriendRequestListView,
    FriendsListView,
    PendingApprovalsView,
    ReviewFriendRequestView,
)

urlpatterns = [
    path(
        "search/",
        UserSearchView.as_view(),
        name="user_search"
    ),
    path(
        "request/",
        SendFriendRequestView.as_view(),
        name="send_friend_request"
    ),
    path(
        "requests/",
        FriendRequestListView.as_view(),
        name="friend_requests"
    ),
    path(
        "friends/",
        FriendsListView.as_view(),
        name="friends_list"
    ),
    path(
        "approvals/",
        PendingApprovalsView.as_view(),
        name="pending_approvals"
    ),
    path(
        "approvals/<int:request_id>/",
        ReviewFriendRequestView.as_view(),
        name="review_friend_request"
    ),
]