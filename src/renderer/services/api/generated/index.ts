/* eslint-disable */
/* tslint:disable */
/*
 * ---------------------------------------------------------------
 * ## THIS FILE WAS GENERATED VIA SWAGGER-TYPESCRIPT-API        ##
 * ##                                                           ##
 * ## AUTHOR: acacode                                           ##
 * ## SOURCE: https://github.com/acacode/swagger-typescript-api ##
 * ---------------------------------------------------------------
 */

export interface CaptureRequest {
  target: "code" | "notes" | "http";
  name?: string;
  folderId?: number | null;
  text?: string;
  markdown?: string;
  url?: string;
  pageTitle?: string;
  suggestedName?: string;
  sourceTitle?: string;
  sourceUrl?: string;
  contextLabel?: string;
  language?: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  source?: {
    title?: string;
    url?: string;
    capturedAt?: number;
  };
}

export interface CaptureResponse {
  target: "code" | "notes" | "http";
  id: number;
}

export interface SnippetContentsAdd {
  label: string;
  value: string | null;
  language: string;
}

export interface SnippetContentsOrder {
  contentIds: number[];
}

export interface SnippetContentsUpdate {
  label?: string;
  value?: string | null;
  language?: string;
}

export interface SnippetItemResponse {
  id: number;
  name: string;
  description: string | null;
  tags: {
    id: number;
    name: string;
  }[];
  folder: {
    id: number;
    name: string;
  } | null;
  isFavorites: number;
  isDeleted: number;
  createdAt: number;
  updatedAt: number;
  pendingCloudDownload?: boolean;
  contents: {
    id: number;
    label: string;
    value: string | null;
    language: string;
  }[];
}

export interface SnippetsAdd {
  name: string;
  folderId?: number | null;
}

export interface SnippetsUpdate {
  name?: string;
  folderId?: number | null;
  description?: string | null;
  /**
   * @min 0
   * @max 1
   */
  isDeleted?: number;
  /**
   * @min 0
   * @max 1
   */
  isFavorites?: number;
}

export interface SnippetsCountsResponse {
  total: number;
  trash: number;
}

export interface SnippetsQuery {
  search?: string;
  sort?: string;
  order?: "ASC" | "DESC";
  /**
   * @min 0
   * @max 1
   */
  searchNameOnly?: number;
  folderId?: number;
  tagId?: number;
  /**
   * @min 0
   * @max 1
   */
  isFavorites?: number;
  /**
   * @min 0
   * @max 1
   */
  isDeleted?: number;
  /**
   * @min 0
   * @max 1
   */
  isInbox?: number;
}

export type SnippetsResponse = {
  id: number;
  name: string;
  description: string | null;
  tags: {
    id: number;
    name: string;
  }[];
  folder: {
    id: number;
    name: string;
  } | null;
  isFavorites: number;
  isDeleted: number;
  createdAt: number;
  updatedAt: number;
  pendingCloudDownload?: boolean;
  contents: {
    id: number;
    label: string;
    language: string;
  }[];
}[];

export interface FoldersAdd {
  name: string;
  parentId?: number | null;
}

export type FoldersResponse = {
  id: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  icon: string | null;
  parentId: number | null;
  isOpen: number;
  defaultLanguage: string;
  orderIndex: number;
}[];

export interface FoldersUpdate {
  name?: string;
  icon?: string | null;
  defaultLanguage?: string;
  parentId?: number | null;
  /**
   * @min 0
   * @max 1
   */
  isOpen?: number;
  orderIndex?: number;
}

export type FoldersTreeResponse = {
  id: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  icon: string | null;
  parentId: number | null;
  isOpen: number;
  defaultLanguage: string;
  orderIndex: number;
  children: any[];
}[];

export interface VaultDoctorInput {
  decisions?: {
    groupId: string;
    keepPath: string;
  }[];
  spaces?: ("code" | "notes" | "http" | "math")[];
}

export interface VaultDoctorResponse {
  conflictGroups: {
    id: string;
    items: {
      action:
        | "create-folder-metadata"
        | "detect-conflict"
        | "write-frontmatter"
        | "register-file"
        | "reassign-id"
        | "repair-environment-state"
        | "repair-math-state"
        | "sync-state"
        | "skip";
      fingerprint: {
        mtimeMs: number;
        path: string;
        size: number;
      };
      kind: "conflict" | "environment" | "file" | "folder" | "math-sheet" | "note" | "snippet";
      path: string;
      space: "code" | "notes" | "http" | "math";
      status: "applied" | "blocked" | "needs-decision" | "pending" | "skipped";
    }[];
    reason: "conflicted-copy" | "duplicate-id" | "invalid-frontmatter" | "merge-markers";
  }[];
  items: {
    action:
      | "create-folder-metadata"
      | "detect-conflict"
      | "write-frontmatter"
      | "register-file"
      | "reassign-id"
      | "repair-environment-state"
      | "repair-math-state"
      | "sync-state"
      | "skip";
    fingerprint: {
      mtimeMs: number;
      path: string;
      size: number;
    };
    kind: "conflict" | "environment" | "file" | "folder" | "math-sheet" | "note" | "snippet";
    path: string;
    space: "code" | "notes" | "http" | "math";
    status: "applied" | "blocked" | "needs-decision" | "pending" | "skipped";
  }[];
  notReady?: boolean;
  summary: {
    affectedFiles: number;
    blocked: number;
    conflicts: number;
    folders: number;
    httpEnvironments: number;
    httpRequests: number;
    mathSheets: number;
    notes: number;
    skipped: number;
    snippets: number;
    warnings: number;
  };
  warnings: {
    code: string;
    details?: object;
    path: string;
    space: "code" | "notes" | "http" | "math";
  }[];
}

export interface TagsAdd {
  name: string;
}

export type TagsResponse = {
  id: number;
  name: string;
}[];

export interface TagsAddResponse {
  id: number;
}

export interface NotesDashboardResponse {
  stats: {
    notesCount: number;
    wordsCount: number;
    foldersCount: number;
    tagsCount: number;
  };
  activity: {
    days: object;
    notesUpdatedToday: number;
    notesUpdatedLast7Days: number;
  };
  recent: {
    id: number;
    name: string;
    folder: {
      id: number;
      name: string;
    } | null;
    updatedAt: number;
  }[];
  topLinked: {
    id: number;
    name: string;
    incomingLinksCount: number;
  }[];
  graphPreview: {
    nodes: {
      id: number;
      name: string;
      folderId: number | null;
      incomingLinksCount: number;
    }[];
    edges: {
      source: number;
      target: number;
    }[];
  };
}

export interface NotesGraphResponse {
  nodes: {
    id: number;
    name: string;
    folderId: number | null;
    tagIds: number[];
    incomingLinksCount: number;
  }[];
  edges: {
    source: number;
    target: number;
  }[];
}

export interface NotesAdd {
  name: string;
  folderId?: number | null;
  properties?: object;
}

export interface NotesContentUpdate {
  content: string;
}

export interface NotesCountsResponse {
  total: number;
  trash: number;
}

export interface NotesTasksCleanupResponse {
  count: number;
}

export interface NoteItemResponse {
  id: number;
  name: string;
  description: string | null;
  properties: object;
  tags: {
    id: number;
    name: string;
  }[];
  folder: {
    id: number;
    name: string;
  } | null;
  isFavorites: number;
  isDeleted: number;
  createdAt: number;
  updatedAt: number;
  pendingCloudDownload?: boolean;
  content: string;
}

export type NoteProperties = object;

export type NotesResponse = {
  id: number;
  name: string;
  description: string | null;
  properties: object;
  tags: {
    id: number;
    name: string;
  }[];
  folder: {
    id: number;
    name: string;
  } | null;
  isFavorites: number;
  isDeleted: number;
  createdAt: number;
  updatedAt: number;
  pendingCloudDownload?: boolean;
}[];

export interface NotesQuery {
  search?: string;
  sort?: string;
  order?: "ASC" | "DESC";
  /**
   * @min 0
   * @max 1
   */
  searchNameOnly?: number;
  folderId?: number;
  tagId?: number;
  /**
   * @min 0
   * @max 1
   */
  isFavorites?: number;
  /**
   * @min 0
   * @max 1
   */
  isDeleted?: number;
  /**
   * @min 0
   * @max 1
   */
  isInbox?: number;
  propertyDue?: "today" | "upcoming";
  propertyStatus?: string;
  propertyStatusNot?: string;
  propertyType?: string;
  /**
   * @min 0
   * @max 1
   */
  hideCompletedTasks?: number;
}

export interface NotePropertiesUpdate {
  properties?: object;
  unset?: string[];
}

export interface NotesUpdate {
  name?: string;
  folderId?: number | null;
  description?: string | null;
  /**
   * @min 0
   * @max 1
   */
  isDeleted?: number;
  /**
   * @min 0
   * @max 1
   */
  isFavorites?: number;
}

export interface NoteFoldersAdd {
  name: string;
  parentId?: number | null;
}

export type NoteFoldersResponse = {
  id: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  icon: string | null;
  parentId: number | null;
  isOpen: number;
  orderIndex: number;
}[];

export type NoteFoldersTreeResponse = {
  id: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  icon: string | null;
  parentId: number | null;
  isOpen: number;
  orderIndex: number;
  children: any[];
}[];

export interface NoteFoldersUpdate {
  name?: string;
  icon?: string | null;
  parentId?: number | null;
  /**
   * @min 0
   * @max 1
   */
  isOpen?: number;
  orderIndex?: number;
}

export interface NoteTagsAdd {
  name: string;
}

export interface NoteTagsAddResponse {
  id: number;
}

export type NoteTagsResponse = {
  id: number;
  name: string;
}[];

export interface NoteTagsUpdate {
  name: string;
}

export interface InternalLinksResolveBody {
  /** @maxItems 500 */
  titles: string[];
}

export type InternalLinksResolveResponse = {
  title: string;
  resolved: {
    type: "snippet" | "note" | "http-request";
    id: number;
    name: string;
    folder: {
      id: number;
      name: string;
    } | null;
    isDeleted: number;
    firstContent?: {
      language: string;
      value: string | null;
    } | null;
    contentExcerpt?: string;
    request?: {
      method: string;
      url: string;
      description: string;
    };
  } | null;
}[];

export interface HttpFoldersAdd {
  name: string;
  icon?: string | null;
  parentId?: number | null;
}

export type HttpFoldersResponse = {
  collectionConfig?: {
    postResponseOrder?: "parent-first" | "child-first";
    /** @maxLength 1048576 */
    documentation: string;
    /** @maxLength 256 */
    version: string;
    /** @maxItems 1000 */
    headers: {
      key: string;
      value: string;
      enabled?: boolean;
      description?: string;
    }[];
    /** @maxItems 1000 */
    variables: {
      key: string;
      value: string;
      enabled?: boolean;
      description?: string;
    }[];
    auth: {
      type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
      key?: string;
      value?: string;
      in?: "header" | "query";
      token?: string;
      username?: string;
      password?: string;
      oauth2?: {
        grantType: "client_credentials" | "authorization_code_pkce";
        /** @maxLength 8192 */
        authUrl?: string;
        /** @maxLength 8192 */
        tokenUrl: string;
        /** @maxLength 32768 */
        clientId?: string;
        /** @maxLength 32768 */
        clientSecret?: string;
        /** @maxLength 32768 */
        scope?: string;
        /** @maxLength 32768 */
        audience?: string;
        /** @maxLength 8192 */
        redirectUri?: string;
        clientAuth?: "body" | "header";
        /** @maxLength 128 */
        headerPrefix?: string;
        /** @maxLength 128 */
        tokenVariable?: string;
      };
      awsSigV4?: {
        /** @maxLength 32768 */
        accessKeyId: string;
        /** @maxLength 32768 */
        secretAccessKey: string;
        /** @maxLength 256 */
        region: string;
        /** @maxLength 256 */
        service: string;
        /** @maxLength 32768 */
        sessionToken?: string;
      };
    };
    runtime: {
      transport?: {
        /**
         * @min 0
         * @multipleOf 1
         * @max 2147483647
         */
        timeoutMs?: number;
        /**
         * @min 0
         * @multipleOf 1
         * @max 9007199254740991
         */
        maxResponseBytes?: number;
        protocolVersion?: "http1" | "auto" | "http2";
        encodeUrl?: boolean;
        followOriginalHttpMethod?: boolean;
        followAuthorizationHeader?: boolean;
        removeRefererHeaderOnRedirect?: boolean;
        followRedirects?: boolean;
        /**
         * @min 0
         * @multipleOf 1
         * @max 100
         */
        maxRedirects?: number;
        skipCertificateVerification?: boolean;
      };
      scripts?: {
        /** @maxLength 65536 */
        preRequest: string;
        /** @maxLength 65536 */
        postResponse: string;
      };
      version: 1 | 2;
      /** @maxItems 100 */
      extractions: {
        name: string;
        source: "json" | "header";
        path: string;
      }[];
      /** @maxItems 100 */
      assertions: {
        name: string;
        source: "json" | "header" | "status" | "durationMs";
        path?: string;
        operator:
          | "eq"
          | "neq"
          | "exists"
          | "contains"
          | "gt"
          | "gte"
          | "lt"
          | "lte"
          | "notContains"
          | "startsWith"
          | "endsWith"
          | "matches"
          | "notMatches"
          | "length"
          | "between"
          | "in"
          | "notIn"
          | "isString"
          | "isNumber"
          | "isBoolean"
          | "isArray"
          | "isObject"
          | "isNull";
        expected?: string | number | boolean | null | (string | number | boolean | null)[];
      }[];
    };
  } | null;
  collectionConfigState?: "ready" | "invalid";
  id: number;
  name: string;
  icon: string | null;
  createdAt: number;
  updatedAt: number;
  parentId: number | null;
  isOpen: number;
  orderIndex: number;
}[];

export type HttpFoldersTreeResponse = {
  collectionConfig?: {
    postResponseOrder?: "parent-first" | "child-first";
    /** @maxLength 1048576 */
    documentation: string;
    /** @maxLength 256 */
    version: string;
    /** @maxItems 1000 */
    headers: {
      key: string;
      value: string;
      enabled?: boolean;
      description?: string;
    }[];
    /** @maxItems 1000 */
    variables: {
      key: string;
      value: string;
      enabled?: boolean;
      description?: string;
    }[];
    auth: {
      type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
      key?: string;
      value?: string;
      in?: "header" | "query";
      token?: string;
      username?: string;
      password?: string;
      oauth2?: {
        grantType: "client_credentials" | "authorization_code_pkce";
        /** @maxLength 8192 */
        authUrl?: string;
        /** @maxLength 8192 */
        tokenUrl: string;
        /** @maxLength 32768 */
        clientId?: string;
        /** @maxLength 32768 */
        clientSecret?: string;
        /** @maxLength 32768 */
        scope?: string;
        /** @maxLength 32768 */
        audience?: string;
        /** @maxLength 8192 */
        redirectUri?: string;
        clientAuth?: "body" | "header";
        /** @maxLength 128 */
        headerPrefix?: string;
        /** @maxLength 128 */
        tokenVariable?: string;
      };
      awsSigV4?: {
        /** @maxLength 32768 */
        accessKeyId: string;
        /** @maxLength 32768 */
        secretAccessKey: string;
        /** @maxLength 256 */
        region: string;
        /** @maxLength 256 */
        service: string;
        /** @maxLength 32768 */
        sessionToken?: string;
      };
    };
    runtime: {
      transport?: {
        /**
         * @min 0
         * @multipleOf 1
         * @max 2147483647
         */
        timeoutMs?: number;
        /**
         * @min 0
         * @multipleOf 1
         * @max 9007199254740991
         */
        maxResponseBytes?: number;
        protocolVersion?: "http1" | "auto" | "http2";
        encodeUrl?: boolean;
        followOriginalHttpMethod?: boolean;
        followAuthorizationHeader?: boolean;
        removeRefererHeaderOnRedirect?: boolean;
        followRedirects?: boolean;
        /**
         * @min 0
         * @multipleOf 1
         * @max 100
         */
        maxRedirects?: number;
        skipCertificateVerification?: boolean;
      };
      scripts?: {
        /** @maxLength 65536 */
        preRequest: string;
        /** @maxLength 65536 */
        postResponse: string;
      };
      version: 1 | 2;
      /** @maxItems 100 */
      extractions: {
        name: string;
        source: "json" | "header";
        path: string;
      }[];
      /** @maxItems 100 */
      assertions: {
        name: string;
        source: "json" | "header" | "status" | "durationMs";
        path?: string;
        operator:
          | "eq"
          | "neq"
          | "exists"
          | "contains"
          | "gt"
          | "gte"
          | "lt"
          | "lte"
          | "notContains"
          | "startsWith"
          | "endsWith"
          | "matches"
          | "notMatches"
          | "length"
          | "between"
          | "in"
          | "notIn"
          | "isString"
          | "isNumber"
          | "isBoolean"
          | "isArray"
          | "isObject"
          | "isNull";
        expected?: string | number | boolean | null | (string | number | boolean | null)[];
      }[];
    };
  } | null;
  collectionConfigState?: "ready" | "invalid";
  id: number;
  name: string;
  icon: string | null;
  createdAt: number;
  updatedAt: number;
  parentId: number | null;
  isOpen: number;
  orderIndex: number;
  children: any[];
}[];

export interface HttpFoldersUpdate {
  collectionConfig?: {
    postResponseOrder?: "parent-first" | "child-first";
    /** @maxLength 1048576 */
    documentation: string;
    /** @maxLength 256 */
    version: string;
    /** @maxItems 1000 */
    headers: {
      key: string;
      value: string;
      enabled?: boolean;
      description?: string;
    }[];
    /** @maxItems 1000 */
    variables: {
      key: string;
      value: string;
      enabled?: boolean;
      description?: string;
    }[];
    auth: {
      type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
      key?: string;
      value?: string;
      in?: "header" | "query";
      token?: string;
      username?: string;
      password?: string;
      oauth2?: {
        grantType: "client_credentials" | "authorization_code_pkce";
        /** @maxLength 8192 */
        authUrl?: string;
        /** @maxLength 8192 */
        tokenUrl: string;
        /** @maxLength 32768 */
        clientId?: string;
        /** @maxLength 32768 */
        clientSecret?: string;
        /** @maxLength 32768 */
        scope?: string;
        /** @maxLength 32768 */
        audience?: string;
        /** @maxLength 8192 */
        redirectUri?: string;
        clientAuth?: "body" | "header";
        /** @maxLength 128 */
        headerPrefix?: string;
        /** @maxLength 128 */
        tokenVariable?: string;
      };
      awsSigV4?: {
        /** @maxLength 32768 */
        accessKeyId: string;
        /** @maxLength 32768 */
        secretAccessKey: string;
        /** @maxLength 256 */
        region: string;
        /** @maxLength 256 */
        service: string;
        /** @maxLength 32768 */
        sessionToken?: string;
      };
    };
    runtime: {
      transport?: {
        /**
         * @min 0
         * @multipleOf 1
         * @max 2147483647
         */
        timeoutMs?: number;
        /**
         * @min 0
         * @multipleOf 1
         * @max 9007199254740991
         */
        maxResponseBytes?: number;
        protocolVersion?: "http1" | "auto" | "http2";
        encodeUrl?: boolean;
        followOriginalHttpMethod?: boolean;
        followAuthorizationHeader?: boolean;
        removeRefererHeaderOnRedirect?: boolean;
        followRedirects?: boolean;
        /**
         * @min 0
         * @multipleOf 1
         * @max 100
         */
        maxRedirects?: number;
        skipCertificateVerification?: boolean;
      };
      scripts?: {
        /** @maxLength 65536 */
        preRequest: string;
        /** @maxLength 65536 */
        postResponse: string;
      };
      version: 1 | 2;
      /** @maxItems 100 */
      extractions: {
        name: string;
        source: "json" | "header";
        path: string;
      }[];
      /** @maxItems 100 */
      assertions: {
        name: string;
        source: "json" | "header" | "status" | "durationMs";
        path?: string;
        operator:
          | "eq"
          | "neq"
          | "exists"
          | "contains"
          | "gt"
          | "gte"
          | "lt"
          | "lte"
          | "notContains"
          | "startsWith"
          | "endsWith"
          | "matches"
          | "notMatches"
          | "length"
          | "between"
          | "in"
          | "notIn"
          | "isString"
          | "isNumber"
          | "isBoolean"
          | "isArray"
          | "isObject"
          | "isNull";
        expected?: string | number | boolean | null | (string | number | boolean | null)[];
      }[];
    };
  };
  name?: string;
  icon?: string | null;
  parentId?: number | null;
  /**
   * @min 0
   * @max 1
   */
  isOpen?: number;
  orderIndex?: number;
}

export interface HttpRuntime {
  transport?: {
    /**
     * @min 0
     * @multipleOf 1
     * @max 2147483647
     */
    timeoutMs?: number;
    /**
     * @min 0
     * @multipleOf 1
     * @max 9007199254740991
     */
    maxResponseBytes?: number;
    protocolVersion?: "http1" | "auto" | "http2";
    encodeUrl?: boolean;
    followOriginalHttpMethod?: boolean;
    followAuthorizationHeader?: boolean;
    removeRefererHeaderOnRedirect?: boolean;
    followRedirects?: boolean;
    /**
     * @min 0
     * @multipleOf 1
     * @max 100
     */
    maxRedirects?: number;
    skipCertificateVerification?: boolean;
  };
  scripts?: {
    /** @maxLength 65536 */
    preRequest: string;
    /** @maxLength 65536 */
    postResponse: string;
  };
  version: 1 | 2;
  /** @maxItems 100 */
  extractions: {
    name: string;
    source: "json" | "header";
    path: string;
  }[];
  /** @maxItems 100 */
  assertions: {
    name: string;
    source: "json" | "header" | "status" | "durationMs";
    path?: string;
    operator:
      | "eq"
      | "neq"
      | "exists"
      | "contains"
      | "gt"
      | "gte"
      | "lt"
      | "lte"
      | "notContains"
      | "startsWith"
      | "endsWith"
      | "matches"
      | "notMatches"
      | "length"
      | "between"
      | "in"
      | "notIn"
      | "isString"
      | "isNumber"
      | "isBoolean"
      | "isArray"
      | "isObject"
      | "isNull";
    expected?: string | number | boolean | null | (string | number | boolean | null)[];
  }[];
}

export interface HttpRuntimeSave {
  runtime: {
    transport?: {
      /**
       * @min 0
       * @multipleOf 1
       * @max 2147483647
       */
      timeoutMs?: number;
      /**
       * @min 0
       * @multipleOf 1
       * @max 9007199254740991
       */
      maxResponseBytes?: number;
      protocolVersion?: "http1" | "auto" | "http2";
      encodeUrl?: boolean;
      followOriginalHttpMethod?: boolean;
      followAuthorizationHeader?: boolean;
      removeRefererHeaderOnRedirect?: boolean;
      followRedirects?: boolean;
      /**
       * @min 0
       * @multipleOf 1
       * @max 100
       */
      maxRedirects?: number;
      skipCertificateVerification?: boolean;
    };
    scripts?: {
      /** @maxLength 65536 */
      preRequest: string;
      /** @maxLength 65536 */
      postResponse: string;
    };
    version: 1 | 2;
    /** @maxItems 100 */
    extractions: {
      name: string;
      source: "json" | "header";
      path: string;
    }[];
    /** @maxItems 100 */
    assertions: {
      name: string;
      source: "json" | "header" | "status" | "durationMs";
      path?: string;
      operator:
        | "eq"
        | "neq"
        | "exists"
        | "contains"
        | "gt"
        | "gte"
        | "lt"
        | "lte"
        | "notContains"
        | "startsWith"
        | "endsWith"
        | "matches"
        | "notMatches"
        | "length"
        | "between"
        | "in"
        | "notIn"
        | "isString"
        | "isNumber"
        | "isBoolean"
        | "isArray"
        | "isObject"
        | "isNull";
      expected?: string | number | boolean | null | (string | number | boolean | null)[];
    }[];
  };
  expectedRevision: string;
}

export interface HttpRuntimeSaveResponse {
  runtimeRevision: string;
}

export interface HttpRequestItemResponse {
  contentRevision: string | null;
  runtimeRevision: string | null;
  runtime: {
    transport?: {
      /**
       * @min 0
       * @multipleOf 1
       * @max 2147483647
       */
      timeoutMs?: number;
      /**
       * @min 0
       * @multipleOf 1
       * @max 9007199254740991
       */
      maxResponseBytes?: number;
      protocolVersion?: "http1" | "auto" | "http2";
      encodeUrl?: boolean;
      followOriginalHttpMethod?: boolean;
      followAuthorizationHeader?: boolean;
      removeRefererHeaderOnRedirect?: boolean;
      followRedirects?: boolean;
      /**
       * @min 0
       * @multipleOf 1
       * @max 100
       */
      maxRedirects?: number;
      skipCertificateVerification?: boolean;
    };
    scripts?: {
      /** @maxLength 65536 */
      preRequest: string;
      /** @maxLength 65536 */
      postResponse: string;
    };
    version: 1 | 2;
    /** @maxItems 100 */
    extractions: {
      name: string;
      source: "json" | "header";
      path: string;
    }[];
    /** @maxItems 100 */
    assertions: {
      name: string;
      source: "json" | "header" | "status" | "durationMs";
      path?: string;
      operator:
        | "eq"
        | "neq"
        | "exists"
        | "contains"
        | "gt"
        | "gte"
        | "lt"
        | "lte"
        | "notContains"
        | "startsWith"
        | "endsWith"
        | "matches"
        | "notMatches"
        | "length"
        | "between"
        | "in"
        | "notIn"
        | "isString"
        | "isNumber"
        | "isBoolean"
        | "isArray"
        | "isObject"
        | "isNull";
      expected?: string | number | boolean | null | (string | number | boolean | null)[];
    }[];
  } | null;
  runtimeState: "ready" | "pending" | "invalid" | "unsupported";
  id: number;
  name: string;
  folderId: number | null;
  protocol?: "http" | "websocket";
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  url: string;
  headers: {
    key: string;
    value: string;
    description?: string;
    enabled?: boolean;
  }[];
  query: {
    key: string;
    value: string;
    description?: string;
    enabled?: boolean;
  }[];
  bodyType: "none" | "json" | "graphql" | "text" | "form-urlencoded" | "multipart" | "binary";
  body: string | null;
  formData: {
    enabled?: boolean;
    description?: string;
    key: string;
    type: "text" | "file";
    value: string;
  }[];
  auth: {
    type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
    key?: string;
    value?: string;
    in?: "header" | "query";
    token?: string;
    username?: string;
    password?: string;
    oauth2?: {
      grantType: "client_credentials" | "authorization_code_pkce";
      /** @maxLength 8192 */
      authUrl?: string;
      /** @maxLength 8192 */
      tokenUrl: string;
      /** @maxLength 32768 */
      clientId?: string;
      /** @maxLength 32768 */
      clientSecret?: string;
      /** @maxLength 32768 */
      scope?: string;
      /** @maxLength 32768 */
      audience?: string;
      /** @maxLength 8192 */
      redirectUri?: string;
      clientAuth?: "body" | "header";
      /** @maxLength 128 */
      headerPrefix?: string;
      /** @maxLength 128 */
      tokenVariable?: string;
    };
    awsSigV4?: {
      /** @maxLength 32768 */
      accessKeyId: string;
      /** @maxLength 32768 */
      secretAccessKey: string;
      /** @maxLength 256 */
      region: string;
      /** @maxLength 256 */
      service: string;
      /** @maxLength 32768 */
      sessionToken?: string;
    };
  };
  description: string;
  filePath: string;
  isFavorites: number;
  isDeleted: number;
  pendingCloudDownload?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface HttpRequestsAdd {
  name: string;
  folderId?: number | null;
  protocol?: "http" | "websocket";
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  url?: string;
}

export interface HttpRequestsQuery {
  search?: string;
  sort?: string;
  order?: "ASC" | "DESC";
  /**
   * @min 0
   * @max 1
   */
  searchNameOnly?: number;
  folderId?: number;
  /**
   * @min 0
   * @max 1
   */
  isFavorites?: number;
  /**
   * @min 0
   * @max 1
   */
  isDeleted?: number;
  /**
   * @min 0
   * @max 1
   */
  isInbox?: number;
}

export type HttpRequestsResponse = {
  id: number;
  name: string;
  folderId: number | null;
  protocol?: "http" | "websocket";
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  url: string;
  headers: {
    key: string;
    value: string;
    description?: string;
    enabled?: boolean;
  }[];
  query: {
    key: string;
    value: string;
    description?: string;
    enabled?: boolean;
  }[];
  bodyType: "none" | "json" | "graphql" | "text" | "form-urlencoded" | "multipart" | "binary";
  formData: {
    enabled?: boolean;
    description?: string;
    key: string;
    type: "text" | "file";
    value: string;
  }[];
  auth: {
    type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
    key?: string;
    value?: string;
    in?: "header" | "query";
    token?: string;
    username?: string;
    password?: string;
    oauth2?: {
      grantType: "client_credentials" | "authorization_code_pkce";
      /** @maxLength 8192 */
      authUrl?: string;
      /** @maxLength 8192 */
      tokenUrl: string;
      /** @maxLength 32768 */
      clientId?: string;
      /** @maxLength 32768 */
      clientSecret?: string;
      /** @maxLength 32768 */
      scope?: string;
      /** @maxLength 32768 */
      audience?: string;
      /** @maxLength 8192 */
      redirectUri?: string;
      clientAuth?: "body" | "header";
      /** @maxLength 128 */
      headerPrefix?: string;
      /** @maxLength 128 */
      tokenVariable?: string;
    };
    awsSigV4?: {
      /** @maxLength 32768 */
      accessKeyId: string;
      /** @maxLength 32768 */
      secretAccessKey: string;
      /** @maxLength 256 */
      region: string;
      /** @maxLength 256 */
      service: string;
      /** @maxLength 32768 */
      sessionToken?: string;
    };
  };
  description: string;
  filePath: string;
  isFavorites: number;
  isDeleted: number;
  pendingCloudDownload?: boolean;
  createdAt: number;
  updatedAt: number;
}[];

export interface HttpRequestsUpdate {
  expectedRevision?: string;
  name?: string;
  folderId?: number | null;
  /**
   * @min 0
   * @max 1
   */
  isDeleted?: number;
  /**
   * @min 0
   * @max 1
   */
  isFavorites?: number;
  protocol?: "http" | "websocket";
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  url?: string;
  headers?: {
    key: string;
    value: string;
    description?: string;
    enabled?: boolean;
  }[];
  query?: {
    key: string;
    value: string;
    description?: string;
    enabled?: boolean;
  }[];
  bodyType?: "none" | "json" | "graphql" | "text" | "form-urlencoded" | "multipart" | "binary";
  body?: string | null;
  formData?: {
    enabled?: boolean;
    description?: string;
    key: string;
    type: "text" | "file";
    value: string;
  }[];
  auth?: {
    type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
    key?: string;
    value?: string;
    in?: "header" | "query";
    token?: string;
    username?: string;
    password?: string;
    oauth2?: {
      grantType: "client_credentials" | "authorization_code_pkce";
      /** @maxLength 8192 */
      authUrl?: string;
      /** @maxLength 8192 */
      tokenUrl: string;
      /** @maxLength 32768 */
      clientId?: string;
      /** @maxLength 32768 */
      clientSecret?: string;
      /** @maxLength 32768 */
      scope?: string;
      /** @maxLength 32768 */
      audience?: string;
      /** @maxLength 8192 */
      redirectUri?: string;
      clientAuth?: "body" | "header";
      /** @maxLength 128 */
      headerPrefix?: string;
      /** @maxLength 128 */
      tokenVariable?: string;
    };
    awsSigV4?: {
      /** @maxLength 32768 */
      accessKeyId: string;
      /** @maxLength 32768 */
      secretAccessKey: string;
      /** @maxLength 256 */
      region: string;
      /** @maxLength 256 */
      service: string;
      /** @maxLength 32768 */
      sessionToken?: string;
    };
  };
  description?: string;
}

export interface HttpRequestsUpdateResponse {
  message: string;
  contentRevision: string;
}

export interface HttpEnvironmentItemResponse {
  id: number;
  name: string;
  variables: object;
  secretKeys: string[];
  missingSecretKeys: string[];
  createdAt: number;
  updatedAt: number;
}

export interface HttpEnvironmentsAdd {
  name: string;
  variables?: object;
}

export interface HttpEnvironmentsResponse {
  activeId: number | null;
  items: {
    id: number;
    name: string;
    variables: object;
    secretKeys: string[];
    missingSecretKeys: string[];
    createdAt: number;
    updatedAt: number;
  }[];
}

export interface HttpEnvironmentsSetActive {
  id: number | null;
}

export interface HttpEnvironmentsUpdate {
  name?: string;
  variables?: object;
}

export interface HttpHistoryItemResponse {
  id: number;
  hasResponse: boolean;
  requestId: number | null;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  url: string;
  status: number | null;
  durationMs: number;
  sizeBytes: number;
  requestedAt: number;
  error?: string;
}

export type HttpHistoryResponse = {
  id: number;
  hasResponse: boolean;
  requestId: number | null;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  url: string;
  status: number | null;
  durationMs: number;
  sizeBytes: number;
  requestedAt: number;
  error?: string;
}[];

export interface HttpImportApplyInput {
  curl?: string;
  files?: {
    content: string;
    encoding?: "text" | "base64";
    name: string;
  }[];
  selectedCollectionIndexes?: number[];
  selectedEnvironmentIndexes?: number[];
}

export interface HttpImportApplyResponse {
  collections: number;
  createdCollectionNames: string[];
  environments: number;
  folders: number;
  requests: number;
  warnings: {
    message: string;
    source: string;
  }[];
}

export interface HttpImportParseCurlInput {
  command: string;
}

export interface HttpImportParseCurlResponse {
  requests: {
    auth: {
      type: "inherit" | "none" | "bearer" | "apikey" | "basic" | "oauth2" | "awssigv4";
      key?: string;
      value?: string;
      in?: "header" | "query";
      token?: string;
      username?: string;
      password?: string;
      oauth2?: {
        grantType: "client_credentials" | "authorization_code_pkce";
        /** @maxLength 8192 */
        authUrl?: string;
        /** @maxLength 8192 */
        tokenUrl: string;
        /** @maxLength 32768 */
        clientId?: string;
        /** @maxLength 32768 */
        clientSecret?: string;
        /** @maxLength 32768 */
        scope?: string;
        /** @maxLength 32768 */
        audience?: string;
        /** @maxLength 8192 */
        redirectUri?: string;
        clientAuth?: "body" | "header";
        /** @maxLength 128 */
        headerPrefix?: string;
        /** @maxLength 128 */
        tokenVariable?: string;
      };
      awsSigV4?: {
        /** @maxLength 32768 */
        accessKeyId: string;
        /** @maxLength 32768 */
        secretAccessKey: string;
        /** @maxLength 256 */
        region: string;
        /** @maxLength 256 */
        service: string;
        /** @maxLength 32768 */
        sessionToken?: string;
      };
    };
    body: string | null;
    bodyType: "none" | "json" | "graphql" | "text" | "form-urlencoded" | "multipart" | "binary";
    formData: {
      enabled?: boolean;
      description?: string;
      key: string;
      type: "text" | "file";
      value: string;
    }[];
    headers: {
      key: string;
      value: string;
      description?: string;
      enabled?: boolean;
    }[];
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
    name: string;
    query: {
      key: string;
      value: string;
      description?: string;
      enabled?: boolean;
    }[];
    url: string;
  }[];
  warnings: {
    message: string;
    source: string;
  }[];
}

export interface HttpImportPreviewInput {
  curl?: string;
  files?: {
    content: string;
    encoding?: "text" | "base64";
    name: string;
  }[];
}

export interface HttpImportPreviewResponse {
  collections: {
    folders: number;
    index: number;
    name: string;
    requests: number;
    sampleRequests?: {
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
      name: string;
      url: string;
    }[];
    runtime: {
      name: string;
      assertions: number;
      scripts: "none" | "converted" | "blocked";
    }[];
  }[];
  environments: {
    index: number;
    name: string;
    variables: number;
  }[];
  warnings: {
    message: string;
    source: string;
  }[];
}

export interface ImportApplyInput {
  files?: {
    content: string;
    encoding?: "text" | "base64";
    name: string;
    relativePath?: string;
  }[];
  source?: "github-gists" | "obsidian" | "raycast-snippets" | "snippetslab" | "vscode-snippets";
  space?: "code" | "notes";
  url?: string;
}

export interface ImportApplyResponse {
  createdRootFolderName: string;
  createdSnippetNames: string[];
  folders: number;
  notes: number;
  snippets: number;
  source: "github-gists" | "obsidian" | "raycast-snippets" | "snippetslab" | "vscode-snippets";
  tags: number;
  warnings: {
    code: string;
    details?: object;
    source: string;
  }[];
}

export interface ImportPreviewInput {
  files?: {
    content: string;
    encoding?: "text" | "base64";
    name: string;
    relativePath?: string;
  }[];
  source?: "github-gists" | "obsidian" | "raycast-snippets" | "snippetslab" | "vscode-snippets";
  space?: "code" | "notes";
  url?: string;
}

export interface ImportPreviewResponse {
  folders: {
    path: string;
    snippets: number;
  }[];
  groups: {
    name: string;
    snippets: number;
  }[];
  notes: number;
  snippets: number;
  source: "github-gists" | "obsidian" | "raycast-snippets" | "snippetslab" | "vscode-snippets";
  tags: string[];
  warnings: {
    code: string;
    details?: object;
    source: string;
  }[];
}

export type QueryParamsType = Record<string | number, any>;
export type ResponseFormat = keyof Omit<Body, "body" | "bodyUsed">;

export interface FullRequestParams extends Omit<RequestInit, "body"> {
  /** set parameter to `true` for call `securityWorker` for this request */
  secure?: boolean;
  /** request path */
  path: string;
  /** content type of request body */
  type?: ContentType;
  /** query params */
  query?: QueryParamsType;
  /** format of response (i.e. response.json() -> format: "json") */
  format?: ResponseFormat;
  /** request body */
  body?: unknown;
  /** base url */
  baseUrl?: string;
  /** request cancellation token */
  cancelToken?: CancelToken;
}

export type RequestParams = Omit<FullRequestParams, "body" | "method" | "query" | "path">;

export interface ApiConfig<SecurityDataType = unknown> {
  baseUrl?: string;
  baseApiParams?: Omit<RequestParams, "baseUrl" | "cancelToken" | "signal">;
  securityWorker?: (securityData: SecurityDataType | null) => Promise<RequestParams | void> | RequestParams | void;
  customFetch?: typeof fetch;
}

export interface HttpResponse<D extends unknown, E extends unknown = unknown> extends Response {
  data: D;
  error: E;
}

type CancelToken = Symbol | string | number;

export enum ContentType {
  Json = "application/json",
  FormData = "multipart/form-data",
  UrlEncoded = "application/x-www-form-urlencoded",
  Text = "text/plain",
}

export class HttpClient<SecurityDataType = unknown> {
  public baseUrl: string = "";
  private securityData: SecurityDataType | null = null;
  private securityWorker?: ApiConfig<SecurityDataType>["securityWorker"];
  private abortControllers = new Map<CancelToken, AbortController>();
  private customFetch = (...fetchParams: Parameters<typeof fetch>) => fetch(...fetchParams);

  private baseApiParams: RequestParams = {
    credentials: "same-origin",
    headers: {},
    redirect: "follow",
    referrerPolicy: "no-referrer",
  };

  constructor(apiConfig: ApiConfig<SecurityDataType> = {}) {
    Object.assign(this, apiConfig);
  }

  public setSecurityData = (data: SecurityDataType | null) => {
    this.securityData = data;
  };

  protected encodeQueryParam(key: string, value: any) {
    const encodedKey = encodeURIComponent(key);
    return `${encodedKey}=${encodeURIComponent(typeof value === "number" ? value : `${value}`)}`;
  }

  protected addQueryParam(query: QueryParamsType, key: string) {
    return this.encodeQueryParam(key, query[key]);
  }

  protected addArrayQueryParam(query: QueryParamsType, key: string) {
    const value = query[key];
    return value.map((v: any) => this.encodeQueryParam(key, v)).join("&");
  }

  protected toQueryString(rawQuery?: QueryParamsType): string {
    const query = rawQuery || {};
    const keys = Object.keys(query).filter((key) => "undefined" !== typeof query[key]);
    return keys
      .map((key) => (Array.isArray(query[key]) ? this.addArrayQueryParam(query, key) : this.addQueryParam(query, key)))
      .join("&");
  }

  protected addQueryParams(rawQuery?: QueryParamsType): string {
    const queryString = this.toQueryString(rawQuery);
    return queryString ? `?${queryString}` : "";
  }

  private contentFormatters: Record<ContentType, (input: any) => any> = {
    [ContentType.Json]: (input: any) =>
      input !== null && (typeof input === "object" || typeof input === "string") ? JSON.stringify(input) : input,
    [ContentType.Text]: (input: any) => (input !== null && typeof input !== "string" ? JSON.stringify(input) : input),
    [ContentType.FormData]: (input: any) =>
      Object.keys(input || {}).reduce((formData, key) => {
        const property = input[key];
        formData.append(
          key,
          property instanceof Blob
            ? property
            : typeof property === "object" && property !== null
              ? JSON.stringify(property)
              : `${property}`,
        );
        return formData;
      }, new FormData()),
    [ContentType.UrlEncoded]: (input: any) => this.toQueryString(input),
  };

  protected mergeRequestParams(params1: RequestParams, params2?: RequestParams): RequestParams {
    return {
      ...this.baseApiParams,
      ...params1,
      ...(params2 || {}),
      headers: {
        ...(this.baseApiParams.headers || {}),
        ...(params1.headers || {}),
        ...((params2 && params2.headers) || {}),
      },
    };
  }

  protected createAbortSignal = (cancelToken: CancelToken): AbortSignal | undefined => {
    if (this.abortControllers.has(cancelToken)) {
      const abortController = this.abortControllers.get(cancelToken);
      if (abortController) {
        return abortController.signal;
      }
      return void 0;
    }

    const abortController = new AbortController();
    this.abortControllers.set(cancelToken, abortController);
    return abortController.signal;
  };

  public abortRequest = (cancelToken: CancelToken) => {
    const abortController = this.abortControllers.get(cancelToken);

    if (abortController) {
      abortController.abort();
      this.abortControllers.delete(cancelToken);
    }
  };

  public request = async <T = any, E = any>({
    body,
    secure,
    path,
    type,
    query,
    format,
    baseUrl,
    cancelToken,
    ...params
  }: FullRequestParams): Promise<HttpResponse<T, E>> => {
    const secureParams =
      ((typeof secure === "boolean" ? secure : this.baseApiParams.secure) &&
        this.securityWorker &&
        (await this.securityWorker(this.securityData))) ||
      {};
    const requestParams = this.mergeRequestParams(params, secureParams);
    const queryString = query && this.toQueryString(query);
    const payloadFormatter = this.contentFormatters[type || ContentType.Json];
    const responseFormat = format || requestParams.format;

    return this.customFetch(`${baseUrl || this.baseUrl || ""}${path}${queryString ? `?${queryString}` : ""}`, {
      ...requestParams,
      headers: {
        ...(requestParams.headers || {}),
        ...(type && type !== ContentType.FormData ? { "Content-Type": type } : {}),
      },
      signal: (cancelToken ? this.createAbortSignal(cancelToken) : requestParams.signal) || null,
      body: typeof body === "undefined" || body === null ? null : payloadFormatter(body),
    }).then(async (response) => {
      const r = response.clone() as HttpResponse<T, E>;
      r.data = null as unknown as T;
      r.error = null as unknown as E;

      const data = !responseFormat
        ? r
        : await response[responseFormat]()
            .then((data) => {
              if (r.ok) {
                r.data = data;
              } else {
                r.error = data;
              }
              return r;
            })
            .catch((e) => {
              r.error = e;
              return r;
            });

      if (cancelToken) {
        this.abortControllers.delete(cancelToken);
      }

      if (!response.ok) throw data;
      return data;
    });
  };
}

/**
 * @title massCode API
 * @version 6.4.0
 *
 * Development documentation
 */
export class Api<SecurityDataType extends unknown> extends HttpClient<SecurityDataType> {
  captures = {
    /**
     * No description
     *
     * @tags Captures
     * @name PostCaptures
     * @request POST:/captures/
     */
    postCaptures: (data: CaptureRequest, params: RequestParams = {}) =>
      this.request<
        CaptureResponse,
        {
          message: string;
        }
      >({
        path: `/captures/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),
  };
  snippets = {
    /**
     * No description
     *
     * @tags Snippets
     * @name GetSnippets
     * @request GET:/snippets/
     */
    getSnippets: (
      query?: {
        search?: string;
        sort?: string;
        order?: "ASC" | "DESC";
        /**
         * @min 0
         * @max 1
         */
        searchNameOnly?: number;
        folderId?: number;
        tagId?: number;
        /**
         * @min 0
         * @max 1
         */
        isFavorites?: number;
        /**
         * @min 0
         * @max 1
         */
        isDeleted?: number;
        /**
         * @min 0
         * @max 1
         */
        isInbox?: number;
      },
      params: RequestParams = {},
    ) =>
      this.request<SnippetsResponse, any>({
        path: `/snippets/`,
        method: "GET",
        query: query,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name PostSnippets
     * @request POST:/snippets/
     */
    postSnippets: (data: SnippetsAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/snippets/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name GetSnippetsCounts
     * @request GET:/snippets/counts
     */
    getSnippetsCounts: (params: RequestParams = {}) =>
      this.request<SnippetsCountsResponse, any>({
        path: `/snippets/counts`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name GetSnippetsById
     * @request GET:/snippets/{id}
     */
    getSnippetsById: (id: string, params: RequestParams = {}) =>
      this.request<
        SnippetItemResponse,
        {
          message: string;
        }
      >({
        path: `/snippets/${id}`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name PatchSnippetsById
     * @request PATCH:/snippets/{id}
     */
    patchSnippetsById: (id: string, data: SnippetsUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/snippets/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name DeleteSnippetsById
     * @request DELETE:/snippets/{id}
     */
    deleteSnippetsById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/snippets/${id}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name PostSnippetsByIdContents
     * @request POST:/snippets/{id}/contents
     */
    postSnippetsByIdContents: (id: string, data: SnippetContentsAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/snippets/${id}/contents`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name PatchSnippetsByIdContentsOrder
     * @request PATCH:/snippets/{id}/contents/order
     */
    patchSnippetsByIdContentsOrder: (id: string, data: SnippetContentsOrder, params: RequestParams = {}) =>
      this.request<
        {
          message: string;
        },
        {
          message: string;
        }
      >({
        path: `/snippets/${id}/contents/order`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name PatchSnippetsByIdContentsByContentId
     * @request PATCH:/snippets/{id}/contents/{contentId}
     */
    patchSnippetsByIdContentsByContentId: (
      id: string,
      contentId: string,
      data: SnippetContentsUpdate,
      params: RequestParams = {},
    ) =>
      this.request<void, any>({
        path: `/snippets/${id}/contents/${contentId}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name DeleteSnippetsByIdContentsByContentId
     * @request DELETE:/snippets/{id}/contents/{contentId}
     */
    deleteSnippetsByIdContentsByContentId: (id: string, contentId: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/snippets/${id}/contents/${contentId}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name PostSnippetsByIdTagsByTagId
     * @request POST:/snippets/{id}/tags/{tagId}
     */
    postSnippetsByIdTagsByTagId: (id: string, tagId: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/snippets/${id}/tags/${tagId}`,
        method: "POST",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name DeleteSnippetsByIdTagsByTagId
     * @request DELETE:/snippets/{id}/tags/{tagId}
     */
    deleteSnippetsByIdTagsByTagId: (id: string, tagId: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/snippets/${id}/tags/${tagId}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Snippets
     * @name DeleteSnippetsTrash
     * @request DELETE:/snippets/trash
     */
    deleteSnippetsTrash: (params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/snippets/trash`,
        method: "DELETE",
        ...params,
      }),
  };
  folders = {
    /**
     * No description
     *
     * @tags Folders
     * @name GetFolders
     * @request GET:/folders/
     */
    getFolders: (params: RequestParams = {}) =>
      this.request<FoldersResponse, any>({
        path: `/folders/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Folders
     * @name PostFolders
     * @request POST:/folders/
     */
    postFolders: (data: FoldersAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/folders/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Folders
     * @name GetFoldersTree
     * @request GET:/folders/tree
     */
    getFoldersTree: (params: RequestParams = {}) =>
      this.request<FoldersTreeResponse, any>({
        path: `/folders/tree`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Folders
     * @name PatchFoldersById
     * @request PATCH:/folders/{id}
     */
    patchFoldersById: (id: string, data: FoldersUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/folders/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Folders
     * @name DeleteFoldersById
     * @request DELETE:/folders/{id}
     */
    deleteFoldersById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/folders/${id}`,
        method: "DELETE",
        ...params,
      }),
  };
  system = {
    /**
     * No description
     *
     * @tags System
     * @name GetSystemStorageVaultPath
     * @request GET:/system/storage-vault-path
     */
    getSystemStorageVaultPath: (params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/system/storage-vault-path`,
        method: "GET",
        ...params,
      }),

    /**
     * No description
     *
     * @tags System
     * @name PostSystemStorageCacheReset
     * @request POST:/system/storage-cache/reset
     */
    postSystemStorageCacheReset: (params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/system/storage-cache/reset`,
        method: "POST",
        ...params,
      }),

    /**
     * No description
     *
     * @tags System
     * @name PostSystemVaultDoctorPreview
     * @request POST:/system/vault-doctor/preview
     */
    postSystemVaultDoctorPreview: (data: VaultDoctorInput, params: RequestParams = {}) =>
      this.request<VaultDoctorResponse, any>({
        path: `/system/vault-doctor/preview`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags System
     * @name PostSystemVaultDoctorApply
     * @request POST:/system/vault-doctor/apply
     */
    postSystemVaultDoctorApply: (data: VaultDoctorInput, params: RequestParams = {}) =>
      this.request<VaultDoctorResponse, any>({
        path: `/system/vault-doctor/apply`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),
  };
  tags = {
    /**
     * No description
     *
     * @tags Tags
     * @name GetTags
     * @request GET:/tags/
     */
    getTags: (params: RequestParams = {}) =>
      this.request<TagsResponse, any>({
        path: `/tags/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Tags
     * @name PostTags
     * @request POST:/tags/
     */
    postTags: (data: TagsAdd, params: RequestParams = {}) =>
      this.request<TagsAddResponse, any>({
        path: `/tags/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Tags
     * @name DeleteTagsById
     * @request DELETE:/tags/{id}
     */
    deleteTagsById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/tags/${id}`,
        method: "DELETE",
        ...params,
      }),
  };
  notes = {
    /**
     * No description
     *
     * @tags Notes Dashboard
     * @name GetNotesDashboard
     * @request GET:/notes/dashboard
     */
    getNotesDashboard: (params: RequestParams = {}) =>
      this.request<NotesDashboardResponse, any>({
        path: `/notes/dashboard`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes Dashboard
     * @name GetNotesGraph
     * @request GET:/notes/graph
     */
    getNotesGraph: (params: RequestParams = {}) =>
      this.request<NotesGraphResponse, any>({
        path: `/notes/graph`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name GetNotes
     * @request GET:/notes/
     */
    getNotes: (
      query?: {
        search?: string;
        sort?: string;
        order?: "ASC" | "DESC";
        /**
         * @min 0
         * @max 1
         */
        searchNameOnly?: number;
        folderId?: number;
        tagId?: number;
        /**
         * @min 0
         * @max 1
         */
        isFavorites?: number;
        /**
         * @min 0
         * @max 1
         */
        isDeleted?: number;
        /**
         * @min 0
         * @max 1
         */
        isInbox?: number;
        propertyDue?: "today" | "upcoming";
        propertyStatus?: string;
        propertyStatusNot?: string;
        propertyType?: string;
        /**
         * @min 0
         * @max 1
         */
        hideCompletedTasks?: number;
      },
      params: RequestParams = {},
    ) =>
      this.request<NotesResponse, any>({
        path: `/notes/`,
        method: "GET",
        query: query,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name PostNotes
     * @request POST:/notes/
     */
    postNotes: (data: NotesAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/notes/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name GetNotesCounts
     * @request GET:/notes/counts
     */
    getNotesCounts: (params: RequestParams = {}) =>
      this.request<NotesCountsResponse, any>({
        path: `/notes/counts`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name GetNotesById
     * @request GET:/notes/{id}
     */
    getNotesById: (id: string, params: RequestParams = {}) =>
      this.request<
        NoteItemResponse,
        {
          message: string;
        }
      >({
        path: `/notes/${id}`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name PatchNotesById
     * @request PATCH:/notes/{id}
     */
    patchNotesById: (id: string, data: NotesUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name DeleteNotesById
     * @request DELETE:/notes/{id}
     */
    deleteNotesById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/${id}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name PatchNotesByIdContent
     * @request PATCH:/notes/{id}/content
     */
    patchNotesByIdContent: (id: string, data: NotesContentUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/${id}/content`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name PatchNotesByIdProperties
     * @request PATCH:/notes/{id}/properties
     */
    patchNotesByIdProperties: (id: string, data: NotePropertiesUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/${id}/properties`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name PostNotesByIdTagsByTagId
     * @request POST:/notes/{id}/tags/{tagId}
     */
    postNotesByIdTagsByTagId: (id: string, tagId: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/${id}/tags/${tagId}`,
        method: "POST",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name DeleteNotesByIdTagsByTagId
     * @request DELETE:/notes/{id}/tags/{tagId}
     */
    deleteNotesByIdTagsByTagId: (id: string, tagId: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/${id}/tags/${tagId}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name DeleteNotesTrash
     * @request DELETE:/notes/trash
     */
    deleteNotesTrash: (params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/notes/trash`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Notes
     * @name PostNotesTasksCleanup
     * @request POST:/notes/tasks/cleanup
     */
    postNotesTasksCleanup: (params: RequestParams = {}) =>
      this.request<NotesTasksCleanupResponse, any>({
        path: `/notes/tasks/cleanup`,
        method: "POST",
        format: "json",
        ...params,
      }),
  };
  noteFolders = {
    /**
     * No description
     *
     * @tags Note Folders
     * @name GetNoteFolders
     * @request GET:/note-folders/
     */
    getNoteFolders: (params: RequestParams = {}) =>
      this.request<NoteFoldersResponse, any>({
        path: `/note-folders/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Folders
     * @name PostNoteFolders
     * @request POST:/note-folders/
     */
    postNoteFolders: (data: NoteFoldersAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/note-folders/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Folders
     * @name GetNoteFoldersTree
     * @request GET:/note-folders/tree
     */
    getNoteFoldersTree: (params: RequestParams = {}) =>
      this.request<NoteFoldersTreeResponse, any>({
        path: `/note-folders/tree`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Folders
     * @name PatchNoteFoldersById
     * @request PATCH:/note-folders/{id}
     */
    patchNoteFoldersById: (id: string, data: NoteFoldersUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/note-folders/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Folders
     * @name DeleteNoteFoldersById
     * @request DELETE:/note-folders/{id}
     */
    deleteNoteFoldersById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/note-folders/${id}`,
        method: "DELETE",
        ...params,
      }),
  };
  noteTags = {
    /**
     * No description
     *
     * @tags Note Tags
     * @name GetNoteTags
     * @request GET:/note-tags/
     */
    getNoteTags: (params: RequestParams = {}) =>
      this.request<NoteTagsResponse, any>({
        path: `/note-tags/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Tags
     * @name PostNoteTags
     * @request POST:/note-tags/
     */
    postNoteTags: (data: NoteTagsAdd, params: RequestParams = {}) =>
      this.request<NoteTagsAddResponse, any>({
        path: `/note-tags/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Tags
     * @name PatchNoteTagsById
     * @request PATCH:/note-tags/{id}
     */
    patchNoteTagsById: (id: string, data: NoteTagsUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/note-tags/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags Note Tags
     * @name DeleteNoteTagsById
     * @request DELETE:/note-tags/{id}
     */
    deleteNoteTagsById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/note-tags/${id}`,
        method: "DELETE",
        ...params,
      }),
  };
  internalLinks = {
    /**
     * No description
     *
     * @tags InternalLinks
     * @name PostInternalLinksResolve
     * @request POST:/internal-links/resolve
     */
    postInternalLinksResolve: (data: InternalLinksResolveBody, params: RequestParams = {}) =>
      this.request<InternalLinksResolveResponse, any>({
        path: `/internal-links/resolve`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),
  };
  httpFolders = {
    /**
     * No description
     *
     * @tags HTTP Folders
     * @name GetHttpFolders
     * @request GET:/http-folders/
     */
    getHttpFolders: (params: RequestParams = {}) =>
      this.request<HttpFoldersResponse, any>({
        path: `/http-folders/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Folders
     * @name PostHttpFolders
     * @request POST:/http-folders/
     */
    postHttpFolders: (data: HttpFoldersAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/http-folders/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Folders
     * @name GetHttpFoldersTree
     * @request GET:/http-folders/tree
     */
    getHttpFoldersTree: (params: RequestParams = {}) =>
      this.request<HttpFoldersTreeResponse, any>({
        path: `/http-folders/tree`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Folders
     * @name PatchHttpFoldersById
     * @request PATCH:/http-folders/{id}
     */
    patchHttpFoldersById: (id: string, data: HttpFoldersUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-folders/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Folders
     * @name DeleteHttpFoldersById
     * @request DELETE:/http-folders/{id}
     */
    deleteHttpFoldersById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-folders/${id}`,
        method: "DELETE",
        ...params,
      }),
  };
  httpRequests = {
    /**
     * No description
     *
     * @tags HTTP Requests
     * @name GetHttpRequests
     * @request GET:/http-requests/
     */
    getHttpRequests: (
      query?: {
        search?: string;
        sort?: string;
        order?: "ASC" | "DESC";
        /**
         * @min 0
         * @max 1
         */
        searchNameOnly?: number;
        folderId?: number;
        /**
         * @min 0
         * @max 1
         */
        isFavorites?: number;
        /**
         * @min 0
         * @max 1
         */
        isDeleted?: number;
        /**
         * @min 0
         * @max 1
         */
        isInbox?: number;
      },
      params: RequestParams = {},
    ) =>
      this.request<HttpRequestsResponse, any>({
        path: `/http-requests/`,
        method: "GET",
        query: query,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Requests
     * @name PostHttpRequests
     * @request POST:/http-requests/
     */
    postHttpRequests: (data: HttpRequestsAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/http-requests/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Requests
     * @name GetHttpRequestsById
     * @request GET:/http-requests/{id}
     */
    getHttpRequestsById: (id: string, params: RequestParams = {}) =>
      this.request<
        HttpRequestItemResponse,
        {
          message: string;
        }
      >({
        path: `/http-requests/${id}`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Requests
     * @name PatchHttpRequestsById
     * @request PATCH:/http-requests/{id}
     */
    patchHttpRequestsById: (id: string, data: HttpRequestsUpdate, params: RequestParams = {}) =>
      this.request<
        HttpRequestsUpdateResponse,
        {
          message: string;
        }
      >({
        path: `/http-requests/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Requests
     * @name DeleteHttpRequestsById
     * @request DELETE:/http-requests/{id}
     */
    deleteHttpRequestsById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-requests/${id}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Requests
     * @name PutHttpRequestsByIdRuntime
     * @request PUT:/http-requests/{id}/runtime
     */
    putHttpRequestsByIdRuntime: (id: string, data: HttpRuntimeSave, params: RequestParams = {}) =>
      this.request<
        HttpRuntimeSaveResponse,
        {
          message: string;
        }
      >({
        path: `/http-requests/${id}/runtime`,
        method: "PUT",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Requests
     * @name DeleteHttpRequestsTrash
     * @request DELETE:/http-requests/trash
     */
    deleteHttpRequestsTrash: (params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-requests/trash`,
        method: "DELETE",
        ...params,
      }),
  };
  httpEnvironments = {
    /**
     * No description
     *
     * @tags HTTP Environments
     * @name GetHttpEnvironments
     * @request GET:/http-environments/
     */
    getHttpEnvironments: (params: RequestParams = {}) =>
      this.request<HttpEnvironmentsResponse, any>({
        path: `/http-environments/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Environments
     * @name PostHttpEnvironments
     * @request POST:/http-environments/
     */
    postHttpEnvironments: (data: HttpEnvironmentsAdd, params: RequestParams = {}) =>
      this.request<
        {
          id: number | bigint;
        },
        any
      >({
        path: `/http-environments/`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Environments
     * @name PatchHttpEnvironmentsById
     * @request PATCH:/http-environments/{id}
     */
    patchHttpEnvironmentsById: (id: string, data: HttpEnvironmentsUpdate, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-environments/${id}`,
        method: "PATCH",
        body: data,
        type: ContentType.Json,
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Environments
     * @name DeleteHttpEnvironmentsById
     * @request DELETE:/http-environments/{id}
     */
    deleteHttpEnvironmentsById: (id: string, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-environments/${id}`,
        method: "DELETE",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Environments
     * @name PostHttpEnvironmentsActive
     * @request POST:/http-environments/active
     */
    postHttpEnvironmentsActive: (data: HttpEnvironmentsSetActive, params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-environments/active`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        ...params,
      }),
  };
  httpHistory = {
    /**
     * No description
     *
     * @tags HTTP History
     * @name GetHttpHistory
     * @request GET:/http-history/
     */
    getHttpHistory: (params: RequestParams = {}) =>
      this.request<HttpHistoryResponse, any>({
        path: `/http-history/`,
        method: "GET",
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP History
     * @name DeleteHttpHistory
     * @request DELETE:/http-history/
     */
    deleteHttpHistory: (params: RequestParams = {}) =>
      this.request<void, any>({
        path: `/http-history/`,
        method: "DELETE",
        ...params,
      }),
  };
  httpImport = {
    /**
     * No description
     *
     * @tags HTTP Import
     * @name PostHttpImportPreview
     * @request POST:/http-import/preview
     */
    postHttpImportPreview: (data: HttpImportPreviewInput, params: RequestParams = {}) =>
      this.request<
        HttpImportPreviewResponse,
        {
          message: string;
        }
      >({
        path: `/http-import/preview`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Import
     * @name PostHttpImportApply
     * @request POST:/http-import/apply
     */
    postHttpImportApply: (data: HttpImportApplyInput, params: RequestParams = {}) =>
      this.request<
        HttpImportApplyResponse,
        {
          message: string;
        }
      >({
        path: `/http-import/apply`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags HTTP Import
     * @name PostHttpImportParseCurl
     * @request POST:/http-import/parse-curl
     */
    postHttpImportParseCurl: (data: HttpImportParseCurlInput, params: RequestParams = {}) =>
      this.request<
        HttpImportParseCurlResponse,
        {
          message: string;
        }
      >({
        path: `/http-import/parse-curl`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),
  };
  imports = {
    /**
     * No description
     *
     * @tags Imports
     * @name PostImportsPreview
     * @request POST:/imports/preview
     */
    postImportsPreview: (data: ImportPreviewInput, params: RequestParams = {}) =>
      this.request<
        ImportPreviewResponse,
        {
          message: string;
        }
      >({
        path: `/imports/preview`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Imports
     * @name PostImportsApply
     * @request POST:/imports/apply
     */
    postImportsApply: (data: ImportApplyInput, params: RequestParams = {}) =>
      this.request<
        ImportApplyResponse,
        {
          message: string;
        }
      >({
        path: `/imports/apply`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),
  };
}
