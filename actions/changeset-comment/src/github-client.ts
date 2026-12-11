import type * as github from "@actions/github";

import { COMMENT_MARKER, type ChangedFile, type CommitInfo } from "./changeset-comment.js";
import type { CommentClient, PullRequestDetails } from "./run.js";

type Octokit = ReturnType<typeof github.getOctokit>;

function splitCommitMessage(message: string): CommitInfo {
  const newlineIndex = message.indexOf("\n");
  if (newlineIndex === -1) {
    return { subject: message, body: "" };
  }

  return { subject: message.slice(0, newlineIndex), body: message.slice(newlineIndex + 1).trim() };
}

export class GitHubCommentClient implements CommentClient {
  constructor(private readonly octokit: Octokit) {}

  async listChangedFiles({ owner, repo, number: pullNumber }: PullRequestDetails): Promise<ChangedFile[]> {
    const files = await this.octokit.paginate(this.octokit.rest.pulls.listFiles, {
      owner,
      repo,
      pull_number: pullNumber,
      per_page: 100,
    });

    return files.map((file) => ({
      filename: file.filename,
      status: file.status,
      previousFilename: file.previous_filename,
    }));
  }

  async listCommits({ owner, repo, number: pullNumber }: PullRequestDetails): Promise<CommitInfo[]> {
    const commits = await this.octokit.paginate(this.octokit.rest.pulls.listCommits, {
      owner,
      repo,
      pull_number: pullNumber,
      per_page: 100,
    });

    return commits.map((commit) => splitCommitMessage(commit.commit.message));
  }

  async findExistingComment({
    owner,
    repo,
    number: issueNumber,
  }: PullRequestDetails): Promise<{ id: number } | undefined> {
    const comments = await this.octokit.paginate(this.octokit.rest.issues.listComments, {
      owner,
      repo,
      issue_number: issueNumber,
      per_page: 100,
    });
    const existing = comments.find((comment) => comment.body?.includes(COMMENT_MARKER));
    return existing ? { id: existing.id } : undefined;
  }

  async updateComment({ owner, repo }: PullRequestDetails, commentId: number, body: string): Promise<void> {
    await this.octokit.rest.issues.updateComment({ owner, repo, comment_id: commentId, body });
  }

  async createComment({ owner, repo, number: issueNumber }: PullRequestDetails, body: string): Promise<void> {
    await this.octokit.rest.issues.createComment({ owner, repo, issue_number: issueNumber, body });
  }
}
