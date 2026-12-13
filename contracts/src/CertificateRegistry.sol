// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CertificateRegistry
/// @notice Registro on-chain de certificados digitales. Cada certificado tiene
///         5 campos de negocio (nombre, curso/evento, nota, fecha, CID) mas
///         metadata de emision (emisor, estado activo).
/// @dev Pensado para Sonic Testnet. IDs secuenciales que empiezan en 1.
contract CertificateRegistry {
    struct Certificate {
        address issuer;
        string recipientName;
        string eventName;
        string grade;
        uint256 issueDate;
        string cid;
        bool active;
    }

    address public owner;
    uint256 private _totalCertificates;
    mapping(uint256 => Certificate) private _certificates;
    mapping(address => uint256) private _issuerCertificateCount;
    mapping(address => bool) public authorizedIssuers;

    event CertificateCreated(
        uint256 indexed certificateId,
        address indexed issuer,
        string recipientName,
        string eventName,
        string grade,
        uint256 issueDate,
        string cid
    );
    event CertificateRevoked(uint256 indexed certificateId, address indexed issuer);
    event CertificateReactivated(uint256 indexed certificateId, address indexed issuer);
    event IssuerAuthorizationChanged(address indexed issuer, bool authorized);

    error NotOwner();
    error NotAuthorizedIssuer();
    error CertificateNotFound();
    error NotIssuerOfCertificate();
    error AlreadyRevoked();
    error AlreadyActive();
    error EmptyField();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAuthorizedIssuer() {
        if (!authorizedIssuers[msg.sender]) revert NotAuthorizedIssuer();
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedIssuers[msg.sender] = true;
        emit IssuerAuthorizationChanged(msg.sender, true);
    }

    /// @notice Autoriza o revoca a una direccion para emitir certificados.
    function setIssuerAuthorization(address issuer, bool authorized) external onlyOwner {
        authorizedIssuers[issuer] = authorized;
        emit IssuerAuthorizationChanged(issuer, authorized);
    }

    /// @notice Crea un certificado. Solo emisores autorizados.
    /// @param issueDate Fecha de emision en segundos UNIX. Si es 0 usa block.timestamp.
    function createCertificate(
        string calldata recipientName,
        string calldata eventName,
        string calldata grade,
        uint256 issueDate,
        string calldata cid
    ) external onlyAuthorizedIssuer returns (uint256 certificateId) {
        if (bytes(recipientName).length == 0) revert EmptyField();
        if (bytes(eventName).length == 0) revert EmptyField();

        certificateId = ++_totalCertificates;
        uint256 effectiveDate = issueDate == 0 ? block.timestamp : issueDate;

        _certificates[certificateId] = Certificate({
            issuer: msg.sender,
            recipientName: recipientName,
            eventName: eventName,
            grade: grade,
            issueDate: effectiveDate,
            cid: cid,
            active: true
        });
        _issuerCertificateCount[msg.sender] += 1;

        emit CertificateCreated(
            certificateId,
            msg.sender,
            recipientName,
            eventName,
            grade,
            effectiveDate,
            cid
        );
    }

    /// @notice Revoca un certificado. Solo el emisor original o el owner.
    function revokeCertificate(uint256 certificateId) external {
        Certificate storage certificate = _getExisting(certificateId);
        if (msg.sender != certificate.issuer && msg.sender != owner) {
            revert NotIssuerOfCertificate();
        }
        if (!certificate.active) revert AlreadyRevoked();
        certificate.active = false;
        emit CertificateRevoked(certificateId, msg.sender);
    }

    /// @notice Reactiva un certificado revocado. Solo el emisor original o el owner.
    function reactivateCertificate(uint256 certificateId) external {
        Certificate storage certificate = _getExisting(certificateId);
        if (msg.sender != certificate.issuer && msg.sender != owner) {
            revert NotIssuerOfCertificate();
        }
        if (certificate.active) revert AlreadyActive();
        certificate.active = true;
        emit CertificateReactivated(certificateId, msg.sender);
    }

    /// @notice Devuelve true solo si el certificado existe y esta activo.
    function verifyCertificate(uint256 certificateId) public view returns (bool) {
        Certificate storage certificate = _certificates[certificateId];
        return certificate.issuer != address(0) && certificate.active;
    }

    function certificateExists(uint256 certificateId) public view returns (bool) {
        return _certificates[certificateId].issuer != address(0);
    }

    function getCertificate(
        uint256 certificateId
    )
        external
        view
        returns (
            address issuer,
            string memory recipientName,
            string memory eventName,
            string memory grade,
            uint256 issueDate,
            string memory cid,
            bool active
        )
    {
        Certificate storage certificate = _getExisting(certificateId);
        return (
            certificate.issuer,
            certificate.recipientName,
            certificate.eventName,
            certificate.grade,
            certificate.issueDate,
            certificate.cid,
            certificate.active
        );
    }

    function getTotalCertificates() external view returns (uint256) {
        return _totalCertificates;
    }

    function getIssuerCertificateCount(address issuer) external view returns (uint256) {
        return _issuerCertificateCount[issuer];
    }

    function _getExisting(uint256 certificateId) private view returns (Certificate storage certificate) {
        certificate = _certificates[certificateId];
        if (certificate.issuer == address(0)) revert CertificateNotFound();
    }
}
