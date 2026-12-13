// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CertificateRegistry} from "../src/CertificateRegistry.sol";

contract CertificateRegistryTest is Test {
    CertificateRegistry internal registry;
    address internal owner = address(this);
    address internal issuer = address(0xA11CE);
    address internal stranger = address(0xBAD);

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

    function setUp() public {
        registry = new CertificateRegistry();
    }

    function _mint(address who, string memory name) internal returns (uint256 id) {
        vm.prank(who);
        id = registry.createCertificate(name, "Curso", "Aprobado", 0, "bafybeigdyrzt");
    }

    // ---------- constructor / autorización ----------

    function testConstructorSetsOwnerAndAuthorizes() public view {
        assertEq(registry.owner(), owner);
        assertTrue(registry.authorizedIssuers(owner));
        assertEq(registry.getTotalCertificates(), 0);
    }

    function testOwnerCanAuthorizeIssuer() public {
        assertFalse(registry.authorizedIssuers(issuer));

        vm.expectEmit(true, false, false, true, address(registry));
        emit IssuerAuthorizationChanged(issuer, true);
        registry.setIssuerAuthorization(issuer, true);

        assertTrue(registry.authorizedIssuers(issuer));
    }

    function testOwnerCanRevokeIssuer() public {
        registry.setIssuerAuthorization(issuer, true);
        registry.setIssuerAuthorization(issuer, false);
        assertFalse(registry.authorizedIssuers(issuer));
    }

    function testOnlyOwnerCanAuthorize() public {
        vm.prank(stranger);
        vm.expectRevert(CertificateRegistry.NotOwner.selector);
        registry.setIssuerAuthorization(stranger, true);
    }

    // ---------- emisión ----------

    function testAuthorizedCanCreate() public {
        uint256 id = _mint(owner, "Ana Perez");
        assertEq(id, 1);
        assertEq(registry.getTotalCertificates(), 1);
        assertTrue(registry.verifyCertificate(id));
        assertTrue(registry.certificateExists(id));

        (
            address certIssuer,
            string memory name,
            string memory eventName,
            string memory grade,
            uint256 issueDate,
            string memory cid,
            bool active
        ) = registry.getCertificate(id);

        assertEq(certIssuer, owner);
        assertEq(name, "Ana Perez");
        assertEq(eventName, "Curso");
        assertEq(grade, "Aprobado");
        assertEq(issueDate, block.timestamp);
        assertEq(cid, "bafybeigdyrzt");
        assertTrue(active);
    }

    function testUnauthorizedCannotCreate() public {
        vm.prank(stranger);
        vm.expectRevert(CertificateRegistry.NotAuthorizedIssuer.selector);
        registry.createCertificate("X", "Y", "Z", 0, "cid");
    }

    function testAuthorizedThirdPartyCanCreateAndCount() public {
        registry.setIssuerAuthorization(issuer, true);

        _mint(issuer, "Luis");
        _mint(issuer, "Maria");

        assertEq(registry.getIssuerCertificateCount(issuer), 2);
        assertEq(registry.getTotalCertificates(), 2);
    }

    function testEmptyFieldsRevert() public {
        vm.expectRevert(CertificateRegistry.EmptyField.selector);
        registry.createCertificate("", "Curso", "Nota", 0, "cid");

        vm.expectRevert(CertificateRegistry.EmptyField.selector);
        registry.createCertificate("Nombre", "", "Nota", 0, "cid");
    }

    function testIssueDateZeroUsesBlockTimestamp() public {
        vm.warp(1_700_000_123);
        uint256 id = _mint(owner, "Ana");
        (, , , , uint256 issueDate, , ) = registry.getCertificate(id);
        assertEq(issueDate, 1_700_000_123);
    }

    function testIssueDateProvidedIsStored() public {
        vm.prank(owner);
        uint256 id = registry.createCertificate("Ana", "Curso", "Nota", 1_600_000_000, "cid");
        (, , , , uint256 issueDate, , ) = registry.getCertificate(id);
        assertEq(issueDate, 1_600_000_000);
    }

    function testCreateEmitsEvent() public {
        vm.expectEmit(true, true, false, true, address(registry));
        emit CertificateCreated(1, owner, "Ana", "Curso", "Aprobado", block.timestamp, "bafybeigdyrzt");
        _mint(owner, "Ana");
    }

    function testGetCertificateRevertsIfMissing() public {
        vm.expectRevert(CertificateRegistry.CertificateNotFound.selector);
        registry.getCertificate(999);
    }

    function testCertificateExistsFalseForMissing() public view {
        assertFalse(registry.certificateExists(42));
    }

    // ---------- revocación ----------

    function testRevokeByIssuer() public {
        uint256 id = _mint(owner, "Ana");
        assertTrue(registry.verifyCertificate(id));

        vm.expectEmit(true, true, false, false, address(registry));
        emit CertificateRevoked(id, owner);
        registry.revokeCertificate(id);

        assertFalse(registry.verifyCertificate(id));
        (, , , , , , bool active) = registry.getCertificate(id);
        assertFalse(active);
    }

    function testRevokeOnlyByIssuerOrOwner() public {
        registry.setIssuerAuthorization(issuer, true);
        uint256 id = _mint(issuer, "Ana");

        vm.prank(stranger);
        vm.expectRevert(CertificateRegistry.NotIssuerOfCertificate.selector);
        registry.revokeCertificate(id);

        registry.revokeCertificate(id); // owner puede
        assertFalse(registry.verifyCertificate(id));
    }

    function testCannotRevokeTwice() public {
        uint256 id = _mint(owner, "Ana");
        registry.revokeCertificate(id);

        vm.expectRevert(CertificateRegistry.AlreadyRevoked.selector);
        registry.revokeCertificate(id);
    }

    function testReactivate() public {
        uint256 id = _mint(owner, "Ana");
        registry.revokeCertificate(id);

        vm.expectEmit(true, true, false, false, address(registry));
        emit CertificateReactivated(id, owner);
        registry.reactivateCertificate(id);

        assertTrue(registry.verifyCertificate(id));
    }

    function testCannotReactivateActive() public {
        uint256 id = _mint(owner, "Ana");
        vm.expectRevert(CertificateRegistry.AlreadyActive.selector);
        registry.reactivateCertificate(id);
    }

    function testReactivateOnlyByIssuerOrOwner() public {
        registry.setIssuerAuthorization(issuer, true);
        uint256 id = _mint(issuer, "Ana");
        registry.revokeCertificate(id);

        vm.prank(stranger);
        vm.expectRevert(CertificateRegistry.NotIssuerOfCertificate.selector);
        registry.reactivateCertificate(id);
    }

    // ---------- fuzzing ligero ----------

    function testFuzzCreateIncrementsTotal(uint8 n) public {
        n = uint8(bound(n, 1, 20));
        for (uint256 i = 0; i < n; i++) {
            _mint(owner, "Estudiante");
        }
        assertEq(registry.getTotalCertificates(), n);
        assertEq(registry.getIssuerCertificateCount(owner), n);
    }
}
